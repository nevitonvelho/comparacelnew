package documents

import (
	"comparacel/backend/internal/catalogprojection"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"comparacel/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Document struct {
	Path    string         `json:"path"`
	Data    map[string]any `json:"data"`
	Version *string        `json:"version"`
}
type Result struct {
	Documents []Document `json:"documents"`
	Version   string     `json:"version"`
}
type Write struct {
	Path      string         `json:"path"`
	Operation string         `json:"operation"`
	Data      map[string]any `json:"data"`
	Merge     bool           `json:"merge"`
}
type Check struct {
	Path    string  `json:"path"`
	Query   *Query  `json:"query"`
	Version *string `json:"version"`
}
type Store struct {
	Pool    *pgxpool.Pool
	Project string
	Now     func() time.Time
}
type queryer interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
}

func New(pool *pgxpool.Pool, project string) *Store {
	return &Store{Pool: pool, Project: project, Now: time.Now}
}
func (s *Store) Get(ctx context.Context, paths []string, fields []string) ([]Document, error) {
	return read(ctx, dbgen.New(s.Pool), paths, fields)
}
func read(ctx context.Context, q *dbgen.Queries, paths []string, fields []string) ([]Document, error) {
	if len(paths) > 200 {
		return nil, invalid("Too many document paths")
	}
	hashes := make([]string, len(paths))
	for i, path := range paths {
		if _, e := Path(path, false); e != nil {
			return nil, e
		}
		hashes[i] = Hash(path)
	}
	rows, e := q.GetDocuments(ctx, hashes)
	if e != nil {
		return nil, e
	}
	indexed := map[string]Document{}
	for _, row := range rows {
		data, e := DecodeFields(row.PayloadRaw, fields, true)
		if e != nil {
			return nil, e
		}
		version := row.Version
		indexed[row.DocumentPath] = Document{row.DocumentPath, data, &version}
	}
	result := make([]Document, 0, len(paths))
	for _, path := range paths {
		if doc, ok := indexed[path]; ok {
			result = append(result, doc)
		} else {
			result = append(result, Document{Path: path})
		}
	}
	return result, nil
}
func (s *Store) Query(ctx context.Context, q Query) (Result, error) { return runQuery(ctx, s.Pool, q) }
func runQuery(ctx context.Context, db queryer, q Query) (Result, error) {
	sql, args, e := CompileQuery(q, false)
	if e != nil {
		return Result{}, e
	}
	rows, e := db.Query(ctx, sql, args...)
	if e != nil {
		return Result{}, e
	}
	defer rows.Close()
	result := Result{Documents: []Document{}}
	for rows.Next() {
		var path, payload, version string
		if e = rows.Scan(&path, &payload, &version); e != nil {
			return result, e
		}
		data, e := DecodeFields(payload, q.Fields, true)
		if e != nil {
			return result, e
		}
		result.Documents = append(result.Documents, Document{path, data, &version})
	}
	if e = rows.Err(); e != nil {
		return result, e
	}
	result.Version = QueryVersion(result.Documents)
	return result, nil
}
func (s *Store) Count(ctx context.Context, q Query) (int64, error) {
	sql, args, e := CompileQuery(q, true)
	if e != nil {
		return 0, e
	}
	var count int64
	e = s.Pool.QueryRow(ctx, sql, args...).Scan(&count)
	if q.Limit != nil && count > int64(*q.Limit) {
		count = int64(*q.Limit)
	}
	return count, e
}
func sameVersion(a, b *string) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

// Locks are acquired in a consistent order for affected collections and collection
// groups. Query checks therefore also detect concurrent insertions (phantoms).
func lockNames(path string) []string {
	parts := strings.Split(path, "/")
	names := []string{"collection:" + strings.Join(parts[:len(parts)-1], "/")}
	if len(parts) == 4 && parts[0] == "users" && Groups[parts[2]] {
		names = append(names, "group:"+parts[2])
	}
	return names
}
func (s *Store) Commit(ctx context.Context, writes []Write, checks []Check) error {
	return s.CommitRelated(ctx, writes, checks, nil)
}

// CommitRelated keeps a domain mutation (for example manual matching review)
// atomic with its document checks, projections, journal and outbox. The callback
// is trusted application code, never an HTTP/client-provided operation.
func (s *Store) CommitRelated(ctx context.Context, writes []Write, checks []Check, related func(pgx.Tx) error) error {
	if len(writes) > 500 || len(checks) > 500 {
		return invalid("Transaction limits exceeded")
	}
	names := map[string]bool{}
	for _, w := range writes {
		if _, e := Path(w.Path, false); e != nil {
			return e
		}
		for _, name := range lockNames(w.Path) {
			names[name] = true
		}
	}
	for _, check := range checks {
		if check.Query != nil {
			if _, _, e := CompileQuery(*check.Query, false); e != nil {
				return e
			}
			prefix := "collection:"
			if check.Query.Group {
				prefix = "group:"
			}
			names[prefix+check.Query.Collection] = true
		} else {
			if _, e := Path(check.Path, false); e != nil {
				return e
			}
			for _, name := range lockNames(check.Path) {
				names[name] = true
			}
		}
	}
	ordered := make([]string, 0, len(names))
	for name := range names {
		ordered = append(ordered, name)
	}
	sort.Strings(ordered)
	tx, e := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if e != nil {
		return e
	}
	defer tx.Rollback(ctx)
	for _, name := range ordered {
		digest := sha256.Sum256([]byte(name))
		key := int64(binary.BigEndian.Uint64(digest[:8]))
		if _, e = tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1)", key); e != nil {
			return e
		}
	}
	queries := dbgen.New(tx)
	for _, check := range checks {
		var actual *string
		if check.Query != nil {
			r, e := runQuery(ctx, tx, *check.Query)
			if e != nil {
				return e
			}
			actual = &r.Version
		} else {
			docs, e := read(ctx, queries, []string{check.Path}, nil)
			if e != nil {
				return e
			}
			actual = docs[0].Version
		}
		if !sameVersion(actual, check.Version) {
			return &Error{409, "Data changed during transaction."}
		}
	}
	for _, write := range writes {
		if e = s.write(ctx, tx, queries, write); e != nil {
			return e
		}
	}
	if related != nil {
		if e = related(tx); e != nil {
			return e
		}
	}
	return tx.Commit(ctx)
}
func (s *Store) write(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, write Write) error {
	parts, _ := Path(write.Path, false)
	hash := Hash(write.Path)
	old, e := q.GetDocumentForWrite(ctx, hash)
	exists := e == nil
	if e != nil && !errors.Is(e, pgx.ErrNoRows) {
		return e
	}
	if write.Operation == "delete" {
		if e = q.DeleteDocument(ctx, hash); e != nil {
			return e
		}
		if len(parts) == 2 && parts[0] == "products" {
			if e = catalogprojection.Sync(ctx, tx, parts[1], s.Now()); e != nil {
				return e
			}
		}
		return journal(ctx, q, dbgen.JournalChangeParams{DocumentPath: write.Path, Operation: "delete"})
	}
	if write.Operation != "set" && write.Operation != "create" && write.Operation != "update" {
		return invalid("Unsupported write operation")
	}
	if write.Operation == "create" && exists || write.Operation == "update" && !exists {
		return &Error{409, "Document precondition failed."}
	}
	payload := map[string]any{}
	if exists {
		if e = DecodeJSON([]byte(old.PayloadRaw), &payload); e != nil {
			return e
		}
	}
	fields := map[string]any{}
	if write.Operation == "update" || write.Merge {
		if previous, ok := payload["fields"].(map[string]any); ok {
			fields = previous
		}
	}
	for name, value := range write.Data {
		encoded, e := encodeValue(value)
		if e != nil {
			return e
		}
		fields[name] = encoded
	}
	payload["fields"] = fields
	if _, ok := payload["name"]; !ok {
		payload["name"] = "projects/" + s.Project + "/databases/(default)/documents/" + write.Path
	}
	payload["updateTime"] = s.Now().UTC().Format("2006-01-02T15:04:05.000000Z")
	if _, ok := payload["createTime"]; !ok {
		payload["createTime"] = payload["updateTime"]
	}
	raw := string(StoredJSON(payload))
	if len(PHPJSON(payload)) > 1048576 {
		return &Error{413, "Document exceeds size limit"}
	}
	var importID pgtype.UUID
	if exists {
		importID = old.ImportID
	} else {
		importID, e = q.LatestImport(ctx)
		if errors.Is(e, pgx.ErrNoRows) {
			return &Error{503, "Initial data import required."}
		}
		if e != nil {
			return e
		}
	}
	decoded, e := DecodeFields(raw, nil, false)
	if e != nil {
		return e
	}
	collection := strings.Join(parts[:len(parts)-1], "/")
	owner := pgtype.Text{}
	if parts[0] == "users" && len(parts) > 2 {
		owner = pgtype.Text{String: parts[1], Valid: true}
	}
	version := Hash(raw)
	e = q.UpsertDocument(ctx, dbgen.UpsertDocumentParams{PathHash: hash, DocumentPath: write.Path, CollectionPath: collection, CollectionHash: Hash(collection), RootCollection: parts[0], DocumentID: parts[len(parts)-1], OwnerUid: owner, PayloadRaw: raw, Payload: JSON(payload), Data: JSON(decoded), Version: version, ImportID: importID})
	if e != nil {
		return e
	}
	if e = project(ctx, tx, parts, hash, owner, decoded); e != nil {
		return e
	}
	if len(parts) == 2 && parts[0] == "products" {
		if e = catalogprojection.Sync(ctx, tx, parts[1], s.Now()); e != nil {
			return e
		}
	}
	return journal(ctx, q, dbgen.JournalChangeParams{DocumentPath: write.Path, Operation: write.Operation, PayloadRaw: pgtype.Text{String: raw, Valid: true}, Version: pgtype.Text{String: version, Valid: true}})
}

func journal(ctx context.Context, q *dbgen.Queries, change dbgen.JournalChangeParams) error {
	sequence, e := q.JournalChange(ctx, change)
	if e != nil {
		return e
	}
	root := strings.SplitN(change.DocumentPath, "/", 2)[0]
	if root != "products" && root != "brands" && root != "categories" && root != "stores" && change.DocumentPath != "siteSettings/categories" {
		return nil
	}
	_, e = q.EnqueueJob(ctx, dbgen.EnqueueJobParams{Kind: "cache.invalidate", IdempotencyKey: fmt.Sprintf("cache.invalidate:%d", sequence), Payload: JSON(map[string]any{"sequence": sequence, "path": change.DocumentPath}), MaxAttempts: 8})
	return e
}

var Projections = map[string]string{"products": "products", "brands": "brands", "categories": "categories", "stores": "stores", "priceHistory": "price_history", "comparisons": "comparisons", "profiles": "profiles", "socialPosts": "social_posts", "pageStats": "page_stats", "reactionStats": "reaction_stats", "adminUserAccess": "admin_user_access", "adminAudit": "admin_audit", "siteSettings": "site_settings", "specKeys": "spec_keys", "specGroups": "spec_groups", "scoreCriteria": "score_criteria"}

func project(ctx context.Context, tx pgx.Tx, parts []string, hash string, owner pgtype.Text, data map[string]any) error {
	table := ""
	kind := ""
	if len(parts) == 2 {
		table = Projections[parts[0]]
	}
	if len(parts) == 4 && parts[0] == "users" && Groups[parts[2]] {
		kind = parts[2]
		table = "user_library_entries"
		if kind == "reactions" {
			table = "user_reactions"
		}
	}
	if table == "" {
		return nil
	}
	id := parts[len(parts)-1]
	params := []any{hash, id, owner, JSON(data)}
	sql := "INSERT INTO " + table + "(source_hash,firebase_id,owner_uid,data"
	values := ") VALUES($1,$2,$3,$4"
	update := "data=excluded.data"
	if table == "products" {
		sql += ",name,category_slug,is_active,best_price_cents,image_url"
		values += ",$5,$6,$7,$8,$9"
		name, _ := data["name"].(string)
		active, _ := data["isActive"].(bool)
		params = append(params, name, data["categorySlug"], active, data["bestPriceCents"], data["imageUrl"])
		update += ",name=excluded.name,category_slug=excluded.category_slug,is_active=excluded.is_active,best_price_cents=excluded.best_price_cents,image_url=excluded.image_url"
	}
	if kind != "" {
		sql += ",kind"
		values += ",$5"
		params = append(params, kind)
	}
	_, e := tx.Exec(ctx, sql+values+") ON CONFLICT(source_hash) DO UPDATE SET "+update, params...)
	return e
}

// ImportPayload builds query/projection data from archived typed bytes without
// rewriting those bytes or their optimistic concurrency version.
func (s *Store) ImportPayload(ctx context.Context, tx pgx.Tx, path, payload string, importID pgtype.UUID) error {
	parts, e := Path(path, false)
	if e != nil {
		return e
	}
	data, e := DecodeFields(payload, nil, false)
	if e != nil {
		return e
	}
	collection := strings.Join(parts[:len(parts)-1], "/")
	owner := pgtype.Text{}
	if parts[0] == "users" && len(parts) > 2 {
		owner = pgtype.Text{String: parts[1], Valid: true}
	}
	e = dbgen.New(tx).UpsertDocument(ctx, dbgen.UpsertDocumentParams{PathHash: Hash(path), DocumentPath: path, CollectionPath: collection, CollectionHash: Hash(collection), RootCollection: parts[0], DocumentID: parts[len(parts)-1], OwnerUid: owner, PayloadRaw: payload, Payload: json.RawMessage(payload), Data: JSON(data), Version: Hash(payload), ImportID: importID})
	if e != nil {
		return e
	}
	return nil // Snapshot importer restores the original projections separately.
}
