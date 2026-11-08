package snapshot

import (
	"bufio"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/go-sql-driver/mysql"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Column struct {
	Name     string `json:"name"`
	Type     string `json:"type"`
	Nullable bool   `json:"nullable"`
}
type Table struct {
	Name       string   `json:"name"`
	Columns    []Column `json:"columns"`
	PrimaryKey []string `json:"primaryKey"`
	DDL        string   `json:"ddl"`
	Rows       int64    `json:"rows"`
	SHA256     string   `json:"sha256"`
}
type Manifest struct {
	Format          int     `json:"format"`
	Database        string  `json:"database"`
	ServerVersion   string  `json:"serverVersion"`
	SessionTimezone string  `json:"sessionTimezone"`
	SystemTimezone  string  `json:"systemTimezone"`
	ExportedAt      string  `json:"exportedAt"`
	Tables          []Table `json:"tables"`
}

// Every non-null SQL cell is base64, preserving binary data and exact JSON bytes.
type Record struct {
	Key   string             `json:"key"`
	Cells map[string]*string `json:"cells"`
}

var identifier = regexp.MustCompile(`^[a-zA-Z0-9_]{1,64}$`)

func text(record Record, key string) (*string, error) {
	value, ok := record.Cells[key]
	if !ok {
		return nil, fmt.Errorf("missing column %s", key)
	}
	if value == nil {
		return nil, nil
	}
	bytes, e := base64.StdEncoding.DecodeString(*value)
	if e != nil || !utf8.Valid(bytes) {
		return nil, fmt.Errorf("invalid UTF-8 SQL value in %s; source archive retained", key)
	}
	result := string(bytes)
	return &result, nil
}
func Export(ctx context.Context, dsn, directory string) (Manifest, error) {
	return exportSnapshot(ctx, dsn, directoryDestination{directory})
}

func exportSnapshot(ctx context.Context, dsn string, destination exportDestination) (Manifest, error) {
	manifest := Manifest{Format: 1, ExportedAt: time.Now().UTC().Format(time.RFC3339Nano), Tables: []Table{}}
	config, e := mysql.ParseDSN(dsn)
	if e != nil {
		return manifest, errors.New("invalid MySQL configuration")
	}
	config.ParseTime = false
	config.MultiStatements = false
	config.InterpolateParams = false
	connector, e := mysql.NewConnector(config)
	if e != nil {
		return manifest, e
	}
	db := sql.OpenDB(connector)
	defer db.Close()
	db.SetMaxOpenConns(1)
	tx, e := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if e != nil {
		return manifest, e
	}
	defer tx.Rollback()
	if e = tx.QueryRowContext(ctx, "SELECT DATABASE(), VERSION(), @@session.time_zone, @@system_time_zone").Scan(&manifest.Database, &manifest.ServerVersion, &manifest.SessionTimezone, &manifest.SystemTimezone); e != nil {
		return manifest, e
	}
	rows, e := tx.QueryContext(ctx, "SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE' ORDER BY table_name")
	if e != nil {
		return manifest, e
	}
	names := []string{}
	for rows.Next() {
		var name string
		if e = rows.Scan(&name); e != nil {
			rows.Close()
			return manifest, e
		}
		if !identifier.MatchString(name) {
			rows.Close()
			return manifest, errors.New("unsupported table name")
		}
		names = append(names, name)
	}
	if e = rows.Err(); e != nil {
		rows.Close()
		return manifest, e
	}
	rows.Close()
	if e = destination.prepare(); e != nil {
		return manifest, errors.New("snapshot destination must not already exist")
	}
	for _, name := range names {
		table := Table{Name: name, Columns: []Column{}, PrimaryKey: []string{}}
		var ignored string
		if e = tx.QueryRowContext(ctx, "SHOW CREATE TABLE `"+name+"`").Scan(&ignored, &table.DDL); e != nil {
			return manifest, e
		}
		columns, e := tx.QueryContext(ctx, "SELECT column_name,column_type,is_nullable FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? ORDER BY ordinal_position", name)
		if e != nil {
			return manifest, e
		}
		for columns.Next() {
			var c Column
			var nullable string
			if e = columns.Scan(&c.Name, &c.Type, &nullable); e != nil {
				columns.Close()
				return manifest, e
			}
			c.Nullable = nullable == "YES"
			table.Columns = append(table.Columns, c)
		}
		if e = columns.Err(); e != nil {
			columns.Close()
			return manifest, e
		}
		columns.Close()
		keys, e := tx.QueryContext(ctx, "SELECT column_name FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND table_name=? AND constraint_name='PRIMARY' ORDER BY ordinal_position", name)
		if e != nil {
			return manifest, e
		}
		for keys.Next() {
			var key string
			if e = keys.Scan(&key); e != nil {
				keys.Close()
				return manifest, e
			}
			table.PrimaryKey = append(table.PrimaryKey, key)
		}
		if e = keys.Err(); e != nil {
			keys.Close()
			return manifest, e
		}
		keys.Close()
		order := ""
		if len(table.PrimaryKey) > 0 {
			quoted := []string{}
			for _, key := range table.PrimaryKey {
				if !identifier.MatchString(key) {
					return manifest, errors.New("invalid primary key column")
				}
				quoted = append(quoted, "`"+key+"`")
			}
			order = " ORDER BY " + strings.Join(quoted, ",")
		}
		source, e := tx.QueryContext(ctx, "SELECT * FROM `"+name+"`"+order)
		if e != nil {
			return manifest, e
		}
		columnNames, e := source.Columns()
		if e != nil {
			source.Close()
			return manifest, e
		}
		file, e := destination.create(name + ".ndjson")
		if e != nil {
			source.Close()
			return manifest, e
		}
		hash := sha256.New()
		writer := bufio.NewWriter(io.MultiWriter(file, hash))
		for source.Next() {
			cells := make([]sql.RawBytes, len(columnNames))
			pointers := make([]any, len(cells))
			for i := range cells {
				pointers[i] = &cells[i]
			}
			if e = source.Scan(pointers...); e != nil {
				source.Close()
				file.Close()
				return manifest, e
			}
			record := Record{Cells: map[string]*string{}}
			for i, column := range columnNames {
				if cells[i] == nil {
					record.Cells[column] = nil
				} else {
					value := base64.StdEncoding.EncodeToString(cells[i])
					record.Cells[column] = &value
				}
			}
			if len(table.PrimaryKey) > 0 {
				key := []*string{}
				for _, name := range table.PrimaryKey {
					key = append(key, record.Cells[name])
				}
				record.Key = documents.Hash(string(documents.JSON(key)))
			} else {
				record.Key = fmt.Sprintf("row-%020d", table.Rows)
			}
			if _, e = writer.Write(append(documents.JSON(record), '\n')); e != nil {
				source.Close()
				file.Close()
				return manifest, e
			}
			table.Rows++
		}
		if e = source.Err(); e != nil {
			source.Close()
			file.Close()
			return manifest, e
		}
		source.Close()
		if e = writer.Flush(); e != nil {
			file.Close()
			return manifest, e
		}
		if e = file.Sync(); e != nil {
			file.Close()
			return manifest, e
		}
		if e = file.Close(); e != nil {
			return manifest, e
		}
		table.SHA256 = hex.EncodeToString(hash.Sum(nil))
		manifest.Tables = append(manifest.Tables, table)
	}
	if e = tx.Commit(); e != nil {
		return manifest, e
	}
	data, e := json.MarshalIndent(manifest, "", "  ")
	if e != nil {
		return manifest, e
	}
	e = destination.manifest(append(data, '\n'))
	return manifest, e
}
func Read(directory string) (Manifest, string, error) {
	var manifest Manifest
	bytes, e := os.ReadFile(filepath.Join(directory, "manifest.json"))
	if e != nil {
		return manifest, "", e
	}
	if e = json.Unmarshal(bytes, &manifest); e != nil {
		return manifest, "", e
	}
	if manifest.Format != 1 {
		return manifest, "", errors.New("unsupported snapshot format")
	}
	names := map[string]bool{}
	for _, table := range manifest.Tables {
		if !identifier.MatchString(table.Name) || names[table.Name] || table.Rows < 0 {
			return manifest, "", errors.New("invalid or repeated snapshot table")
		}
		names[table.Name] = true
		count, hash, e := walk(directory, table, func(Record) error { return nil })
		if e != nil {
			return manifest, "", e
		}
		if hash != table.SHA256 || count != table.Rows {
			return manifest, "", fmt.Errorf("snapshot checksum/count mismatch: %s", table.Name)
		}
	}
	return manifest, documents.Hash(string(bytes)), nil
}
func walk(directory string, table Table, visit func(Record) error) (int64, string, error) {
	file, e := os.Open(filepath.Join(directory, table.Name+".ndjson"))
	if e != nil {
		return 0, "", e
	}
	defer file.Close()
	hash := sha256.New()
	reader := bufio.NewReader(io.TeeReader(file, hash))
	var count int64
	for {
		line, e := reader.ReadBytes('\n')
		if errors.Is(e, io.EOF) && len(line) == 0 {
			break
		}
		if e != nil && !errors.Is(e, io.EOF) {
			return count, "", e
		}
		if len(line) > 64*1024*1024 {
			return count, "", errors.New("snapshot row exceeds safety limit")
		}
		var record Record
		if e = json.Unmarshal(line, &record); e != nil {
			return count, "", e
		}
		if record.Key == "" || len(record.Cells) != len(table.Columns) {
			return count, "", errors.New("invalid row shape")
		}
		for _, column := range table.Columns {
			value, exists := record.Cells[column.Name]
			if !exists {
				return count, "", errors.New("snapshot column missing")
			}
			if value != nil {
				if _, e = base64.StdEncoding.DecodeString(*value); e != nil {
					return count, "", errors.New("invalid cell encoding")
				}
			}
		}
		if e = visit(record); e != nil {
			return count, "", e
		}
		count++
		if e == io.EOF {
			break
		}
	}
	return count, hex.EncodeToString(hash.Sum(nil)), nil
}

// Import refuses an occupied destination. Replay of the same verified snapshot
// only validates it; it never overwrites new data written after initial import.
func Import(ctx context.Context, pool *pgxpool.Pool, directory, expectedDatabase, timezone string, apply bool) (map[string]int64, error) {
	return ImportWithProgress(ctx, pool, directory, expectedDatabase, timezone, apply, nil)
}

func ImportWithProgress(ctx context.Context, pool *pgxpool.Pool, directory, expectedDatabase, timezone string, apply bool, progress func(string, string, int64)) (map[string]int64, error) {
	manifest, snapshotID, e := Read(directory)
	if e != nil {
		return nil, e
	}
	zone, e := time.LoadLocation(timezone)
	if e != nil || timezone == "" {
		return nil, errors.New("explicit valid source timezone required")
	}
	counts := map[string]int64{}
	for _, table := range manifest.Tables {
		counts[table.Name] = table.Rows
	}
	if !apply {
		return counts, nil
	}
	tx, e := pool.Begin(ctx)
	if e != nil {
		return nil, e
	}
	defer tx.Rollback(ctx)
	// Offline bulk-load statements need a bounded budget distinct from the API's
	// 15s request budget. SET LOCAL is reset on either commit or rollback.
	if _, e = tx.Exec(ctx, "SET LOCAL statement_timeout='5min'"); e != nil {
		return nil, e
	}
	var database string
	if e = tx.QueryRow(ctx, "SELECT current_database()").Scan(&database); e != nil || database != expectedDatabase || expectedDatabase == "" {
		return nil, errors.New("destination database confirmation failed")
	}
	if _, e = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(5724839202)"); e != nil {
		return nil, e
	}
	var status string
	e = tx.QueryRow(ctx, "SELECT status FROM migration_runs WHERE id=$1", snapshotID).Scan(&status)
	if e == nil {
		if status != "verified" {
			return nil, errors.New("snapshot import is not verified")
		}
		if e = validateArchive(ctx, tx, directory, manifest, snapshotID, false); e != nil {
			return nil, e
		}
		return counts, tx.Commit(ctx)
	}
	if !errors.Is(e, pgx.ErrNoRows) {
		return nil, e
	}
	var occupied bool
	if e = tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM firebase_documents UNION ALL SELECT 1 FROM users UNION ALL SELECT 1 FROM migration_runs UNION ALL SELECT 1 FROM change_journal)").Scan(&occupied); e != nil {
		return nil, e
	}
	if occupied {
		return nil, errors.New("destination contains data; refusing to overwrite")
	}
	if _, e = tx.Exec(ctx, "INSERT INTO migration_runs(id,manifest,status) VALUES($1,$2,'loading')", snapshotID, documents.JSON(manifest)); e != nil {
		return nil, e
	}
	for _, table := range manifest.Tables {
		_, _, e = walk(directory, table, func(row Record) error {
			_, e := tx.Exec(ctx, "INSERT INTO source_archive(snapshot_id,table_name,row_key,row_data,row_digest) VALUES($1,$2,$3,$4,$5)", snapshotID, table.Name, row.Key, documents.JSON(row.Cells), documents.Hash(string(documents.JSON(row.Cells))))
			return e
		})
		if e != nil {
			return nil, e
		}
		if progress != nil {
			progress("archive", table.Name, table.Rows)
		}
	}
	tables := append([]Table{}, manifest.Tables...)
	rank := func(name string) int {
		switch name {
		case "firebase_imports":
			return 0
		case "firebase_documents":
			return 1
		default:
			return 2
		}
	}
	sort.SliceStable(tables, func(i, j int) bool { return rank(tables[i].Name) < rank(tables[j].Name) })
	store := documents.New(pool, "")
	for _, table := range tables {
		target := table.Name
		if target == "migrations" {
			target = "legacy_migrations"
		}
		if table.Name == "firebase_documents" {
			_, _, e = walk(directory, table, func(row Record) error {
				path, e := text(row, "document_path")
				if e != nil {
					return e
				}
				payload, e := text(row, "payload")
				if e != nil {
					return e
				}
				id, e := text(row, "import_id")
				if e != nil || path == nil || payload == nil || id == nil {
					return errors.New("invalid document import row")
				}
				parts := strings.Split(*path, "/")
				collection := strings.Join(parts[:len(parts)-1], "/")
				expected := map[string]string{"path_hash": documents.Hash(*path), "collection_path": collection, "collection_hash": documents.Hash(collection), "root_collection": parts[0], "document_id": parts[len(parts)-1]}
				for column, want := range expected {
					actual, e := text(row, column)
					if e != nil || actual == nil || *actual != want {
						return errors.New("source document metadata is inconsistent; relationships not rewritten")
					}
				}
				owner, e := text(row, "owner_uid")
				if e != nil {
					return e
				}
				if parts[0] == "users" && len(parts) > 2 {
					if owner == nil || *owner != parts[1] {
						return errors.New("source document owner differs from its path")
					}
				} else if owner != nil {
					return errors.New("unexpected source document owner")
				}
				var uuid pgtype.UUID
				if e = uuid.Scan(*id); e != nil {
					return e
				}
				return store.ImportPayload(ctx, tx, *path, *payload, uuid)
			})
		} else {
			e = loadTable(ctx, tx, directory, table, target, zone)
		}
		if e != nil {
			return nil, fmt.Errorf("materialization failed for %s: %w", table.Name, e)
		}
		if target != "firebase_documents" {
			if _, e = tx.Exec(ctx, "ANALYZE "+pgx.Identifier{target}.Sanitize()); e != nil {
				return nil, e
			}
		}
		if progress != nil {
			progress("materialized", table.Name, table.Rows)
		}
	}
	if _, e = tx.Exec(ctx, "ANALYZE firebase_documents"); e != nil {
		return nil, e
	}
	for _, table := range documents.Projections {
		if _, e = tx.Exec(ctx, "UPDATE firebase_documents d SET data=p.data FROM "+table+" p WHERE d.path_hash=p.source_hash AND d.data::text IS DISTINCT FROM p.data::text"); e != nil {
			return nil, e
		}
	}
	for _, table := range []string{"user_library_entries", "user_reactions"} {
		if _, e = tx.Exec(ctx, "UPDATE firebase_documents d SET data=p.data FROM "+table+" p WHERE d.path_hash=p.source_hash AND d.data::text IS DISTINCT FROM p.data::text"); e != nil {
			return nil, e
		}
	}
	if e = identity.RebuildEmailKeys(ctx, tx); e != nil {
		return nil, e
	}
	for _, table := range []string{"users", "jobs", "failed_jobs"} {
		if _, e = tx.Exec(ctx, "SELECT setval(pg_get_serial_sequence($1,'id'),GREATEST(COALESCE((SELECT max(id) FROM "+table+"),0),1),EXISTS(SELECT 1 FROM "+table+"))", table); e != nil {
			return nil, e
		}
	}
	if e = validateArchive(ctx, tx, directory, manifest, snapshotID, true); e != nil {
		return nil, e
	}
	if _, e = tx.Exec(ctx, "UPDATE migration_runs SET status='verified',verified_at=now() WHERE id=$1", snapshotID); e != nil {
		return nil, e
	}
	return counts, tx.Commit(ctx)
}
func loadTable(ctx context.Context, tx pgx.Tx, directory string, table Table, target string, zone *time.Location) error {
	types := map[string]string{}
	rows, e := tx.Query(ctx, "SELECT column_name,udt_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1", target)
	if e != nil {
		return e
	}
	for rows.Next() {
		var name, kind string
		if e = rows.Scan(&name, &kind); e != nil {
			rows.Close()
			return e
		}
		types[name] = kind
	}
	if e = rows.Err(); e != nil {
		rows.Close()
		return e
	}
	rows.Close()
	if len(types) == 0 {
		return fmt.Errorf("unmapped source table %s; retained in archive, cutover blocked", table.Name)
	}
	columns := []string{}
	values := []string{}
	for index, column := range table.Columns {
		kind := types[column.Name]
		if kind == "" {
			return fmt.Errorf("unmapped source column %s.%s", table.Name, column.Name)
		}
		columns = append(columns, pgx.Identifier{column.Name}.Sanitize())
		cast := map[string]string{"text": "text", "varchar": "text", "int8": "bigint", "int4": "integer", "int2": "smallint", "bool": "boolean", "jsonb": "jsonb", "uuid": "uuid", "timestamptz": "timestamptz"}[kind]
		if cast == "" {
			return errors.New("unsupported destination type")
		}
		values = append(values, fmt.Sprintf("$%d::text::%s", index+1, cast))
	}
	// No conflict update: occupied databases are refused before this point.
	statement := "INSERT INTO " + pgx.Identifier{target}.Sanitize() + "(" + strings.Join(columns, ",") + ") VALUES(" + strings.Join(values, ",") + ")"
	_, _, e = walk(directory, table, func(row Record) error {
		args := make([]any, len(table.Columns))
		for i, column := range table.Columns {
			value, e := text(row, column.Name)
			if e != nil {
				return e
			}
			if value == nil {
				continue
			}
			if types[column.Name] == "timestamptz" {
				parsed, e := time.ParseInLocation("2006-01-02 15:04:05.999999", *value, zone)
				if e != nil {
					return fmt.Errorf("invalid or ambiguous source date in %s", column.Name)
				}
				args[i] = parsed.UTC().Format(time.RFC3339Nano)
			} else {
				args[i] = *value
			}
		}
		_, e := tx.Exec(ctx, statement, args...)
		return e
	})
	return e
}
func validateArchive(ctx context.Context, tx pgx.Tx, directory string, manifest Manifest, snapshotID string, materialized bool) error {
	for _, table := range manifest.Tables {
		var total int64
		if e := tx.QueryRow(ctx, "SELECT count(*) FROM source_archive WHERE snapshot_id=$1 AND table_name=$2", snapshotID, table.Name).Scan(&total); e != nil {
			return e
		}
		if total != table.Rows {
			return fmt.Errorf("archive count differs: %s", table.Name)
		}
		_, _, e := walk(directory, table, func(row Record) error {
			var digest string
			var stored []byte
			e := tx.QueryRow(ctx, "SELECT row_digest,row_data FROM source_archive WHERE snapshot_id=$1 AND table_name=$2 AND row_key=$3", snapshotID, table.Name, row.Key).Scan(&digest, &stored)
			if e != nil {
				return e
			}
			if digest != documents.Hash(string(documents.JSON(row.Cells))) {
				return errors.New("archived row digest differs")
			}
			var cells map[string]*string
			if e = json.Unmarshal(stored, &cells); e != nil || documents.Hash(string(documents.JSON(cells))) != digest {
				return errors.New("archived row data differs from its digest")
			}
			if materialized && table.Name == "firebase_documents" {
				path, e := text(row, "document_path")
				if e != nil || path == nil {
					return errors.New("invalid document path in archive")
				}
				payload, e := text(row, "payload")
				if e != nil || payload == nil {
					return errors.New("invalid document payload in archive")
				}
				var raw, version string
				if e = tx.QueryRow(ctx, "SELECT payload_raw,version FROM firebase_documents WHERE document_path=$1", *path).Scan(&raw, &version); e != nil {
					return e
				}
				if raw != *payload || version != documents.Hash(*payload) {
					return errors.New("materialized document bytes or concurrency version differ")
				}
			}
			return nil
		})
		if e != nil {
			return e
		}
		if !materialized {
			continue
		} // Replay verifies archive only; never restores old rows over Go writes.
		target := table.Name
		if target == "migrations" {
			target = "legacy_migrations"
		}
		if e = tx.QueryRow(ctx, "SELECT count(*) FROM "+pgx.Identifier{target}.Sanitize()).Scan(&total); e != nil {
			return e
		}
		if total != table.Rows {
			return fmt.Errorf("materialized count differs: %s", table.Name)
		}
	}
	return nil
}
