package firebasearchive

import (
	"context"
	"encoding/json"
	"errors"
	"math/big"
	"os"
	"strings"
	"time"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

func sameJSON(left, right []byte) bool {
	var a, b any
	if documents.DecodeJSON(left, &a) != nil || documents.DecodeJSON(right, &b) != nil {
		return false
	}
	return equalValue(a, b)
}
func equalValue(a, b any) bool {
	switch x := a.(type) {
	case json.Number:
		y, ok := b.(json.Number)
		if !ok {
			return false
		}
		p, ok := new(big.Rat).SetString(string(x))
		if !ok {
			return false
		}
		q, ok := new(big.Rat).SetString(string(y))
		return ok && p.Cmp(q) == 0
	case map[string]any:
		y, ok := b.(map[string]any)
		if !ok || len(x) != len(y) {
			return false
		}
		for k, v := range x {
			other, exists := y[k]
			if !exists || !equalValue(v, other) {
				return false
			}
		}
		return true
	case []any:
		y, ok := b.([]any)
		if !ok || len(x) != len(y) {
			return false
		}
		for i, v := range x {
			if !equalValue(v, y[i]) {
				return false
			}
		}
		return true
	default:
		return a == b
	}
}

// Verify performs a consistent read-only comparison. It never repairs or
// overwrites documents that have changed since the historical import.
func Verify(ctx context.Context, pool *pgxpool.Pool, a *Archive, mediaRoot string) (Counts, error) {
	var counts Counts
	root, e := os.OpenRoot(mediaRoot)
	if e != nil {
		return counts, e
	}
	defer root.Close()
	tx, e := pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if e != nil {
		return counts, e
	}
	defer tx.Rollback(ctx)
	imported, e := dbgen.New(tx).FindFirebaseArchiveImport(ctx, a.Checksum)
	if e != nil || !imported.CompletedAt.Valid {
		return counts, errors.New("no completed import matches Firebase archive")
	}
	prefix := "projects/" + a.Manifest.ProjectID + "/databases/" + a.Manifest.DatabaseID + "/documents/"
	e = a.Records(ctx, "firestore.ndjson", func(raw []byte, record map[string]any) error {
		name := text(record, "name")
		if !strings.HasPrefix(name, prefix) {
			return errors.New("Firebase document project/database mismatch")
		}
		p := strings.TrimPrefix(name, prefix)
		parts, err := documents.Path(p, false)
		if err != nil {
			return err
		}
		var expected map[string]any
		if err = documents.DecodeJSON(raw, &expected); err != nil {
			return err
		}
		want := string(documents.StoredJSON(expected))
		decoded, err := documents.DecodeFields(want, nil, false)
		if err != nil {
			return err
		}
		var payload, version, storedPath, collection, collectionHash, rootCollection, documentID string
		var owner pgtype.Text
		var data, typed []byte
		if err = tx.QueryRow(ctx, "SELECT payload_raw,version,document_path,collection_path,collection_hash,root_collection,document_id,owner_uid,data,payload FROM firebase_documents WHERE path_hash=$1 AND import_id=$2", documents.Hash(p), imported.ID).Scan(&payload, &version, &storedPath, &collection, &collectionHash, &rootCollection, &documentID, &owner, &data, &typed); err != nil {
			return err
		}
		expectedCollection := strings.Join(parts[:len(parts)-1], "/")
		expectedOwner := pgtype.Text{}
		if parts[0] == "users" && len(parts) > 2 {
			expectedOwner = pgtype.Text{String: parts[1], Valid: true}
		}
		if payload != want || version != documents.Hash(payload) || storedPath != p || collection != expectedCollection || collectionHash != documents.Hash(collection) || rootCollection != parts[0] || documentID != parts[len(parts)-1] || owner != expectedOwner || !sameJSON(data, documents.JSON(decoded)) || !sameJSON(typed, []byte(want)) {
			return errors.New("historical Firebase document differs")
		}
		table := ""
		if len(parts) == 2 {
			table = documents.Projections[parts[0]]
		}
		if len(parts) == 2 && parts[0] == "products" {
			counts.Products++
		}
		if len(parts) == 4 && parts[0] == "users" && documents.Groups[parts[2]] {
			counts.LibraryEntries++
			table = "user_library_entries"
			if parts[2] == "reactions" {
				table = "user_reactions"
			}
		}
		if table != "" {
			var data []byte
			var projectedID string
			var projectedOwner pgtype.Text
			if err = tx.QueryRow(ctx, "SELECT data,firebase_id,owner_uid FROM "+pgx.Identifier{table}.Sanitize()+" WHERE source_hash=$1", documents.Hash(p)).Scan(&data, &projectedID, &projectedOwner); err != nil {
				return err
			}
			decoded, err := documents.DecodeFields(want, nil, false)
			if err != nil || projectedID != parts[len(parts)-1] || projectedOwner != expectedOwner || !sameJSON(data, documents.JSON(decoded)) {
				return errors.New("historical Firebase projection differs")
			}
			if table == "products" {
				var valid bool
				if err = tx.QueryRow(ctx, `SELECT name=COALESCE(data->>'name','')
 AND category_slug IS NOT DISTINCT FROM data->>'categorySlug'
 AND is_active=COALESCE(data->'isActive'='true'::jsonb,false)
 AND best_price_cents IS NOT DISTINCT FROM ((data->>'bestPriceCents')::numeric)::bigint
 AND image_url IS NOT DISTINCT FROM data->>'imageUrl' FROM products WHERE source_hash=$1`, documents.Hash(p)).Scan(&valid); err != nil || !valid {
					return errors.New("historical product scalar projection differs")
				}
			}
			if len(parts) == 4 && parts[0] == "users" && documents.Groups[parts[2]] {
				var kind string
				if err = tx.QueryRow(ctx, "SELECT kind FROM "+pgx.Identifier{table}.Sanitize()+" WHERE source_hash=$1", documents.Hash(p)).Scan(&kind); err != nil || kind != parts[2] {
					return errors.New("historical library kind differs")
				}
			}
		}
		counts.Documents++
		return nil
	})
	if e != nil {
		return counts, e
	}
	e = a.Records(ctx, "auth.ndjson", func(raw []byte, record map[string]any) error {
		var payload []byte
		var userPresent bool
		if err := tx.QueryRow(ctx, "SELECT payload,EXISTS(SELECT 1 FROM users WHERE firebase_uid=$1) FROM firebase_accounts WHERE uid=$1 AND import_id=$2", text(record, "uid"), imported.ID).Scan(&payload, &userPresent); err != nil {
			return err
		}
		if !userPresent || !sameJSON(payload, raw) {
			return errors.New("historical Firebase account differs")
		}
		var name string
		var email, photo pgtype.Text
		var disabled bool
		var claims []byte
		var verifiedAt pgtype.Timestamptz
		var created time.Time
		var emailKeyValid bool
		if err := tx.QueryRow(ctx, "SELECT name,email,photo_url,disabled,firebase_claims,email_verified_at,created_at,EXISTS(SELECT 1 FROM identity_email_keys k WHERE k.user_id=users.id AND k.email_key=$2) FROM users WHERE firebase_uid=$1", text(record, "uid"), identity.EmailKey(text(record, "email"))).Scan(&name, &email, &photo, &disabled, &claims, &verifiedAt, &created, &emailKeyValid); err != nil {
			return err
		}
		expectedEmail, err := nullable(record, "email")
		if err != nil {
			return err
		}
		expectedPhoto, err := nullable(record, "photoURL")
		if err != nil {
			return err
		}
		expectedDisabled, err := boolean(record, "disabled")
		if err != nil {
			return err
		}
		expectedVerified, err := boolean(record, "emailVerified")
		if err != nil {
			return err
		}
		expectedCreated, err := accountCreated(record, imported.CreatedAt.Time)
		if err != nil {
			return err
		}
		expectedClaims := record["customClaims"]
		if expectedClaims == nil {
			expectedClaims = map[string]any{}
		}
		if name != text(record, "displayName") || email != expectedEmail || photo != expectedPhoto || disabled != expectedDisabled || verifiedAt.Valid != expectedVerified || !created.Equal(expectedCreated) || expectedEmail.Valid && !emailKeyValid || !sameJSON(claims, documents.JSON(expectedClaims)) {
			return errors.New("historical Firebase user differs")
		}
		counts.Accounts++
		return nil
	})
	if e != nil {
		return counts, e
	}
	e = a.Records(ctx, "storage.ndjson", func(_ []byte, record map[string]any) error {
		_, digest, size, err := blobInfo(record)
		if err != nil {
			return err
		}
		var local, storedDigest, bucket, name, generation string
		var storedSize int64
		var metadata []byte
		var mime pgtype.Text
		hash := documents.Hash(text(record, "bucket") + "\x00" + text(record, "name") + "\x00" + text(record, "generation"))
		if err = tx.QueryRow(ctx, "SELECT local_path,sha256,size_bytes,payload,bucket,object_name,generation,content_type FROM firebase_storage_objects WHERE object_hash=$1 AND import_id=$2", hash, imported.ID).Scan(&local, &storedDigest, &storedSize, &metadata, &bucket, &name, &generation, &mime); err != nil {
			return err
		}
		expectedMIME, err := nullable(object(record, "metadata"), "contentType")
		if err != nil {
			return err
		}
		blob, _, _, err := blobInfo(record)
		if err != nil {
			return err
		}
		if storedDigest != digest || storedSize != size || bucket != text(record, "bucket") || name != text(record, "name") || generation != text(record, "generation") || mime != expectedMIME || local != "firebase/"+a.Checksum+"/"+blob || !sameJSON(metadata, documents.JSON(object(record, "metadata"))) {
			return errors.New("historical Firebase Storage metadata differs")
		}
		if err = verifyFile(ctx, root, local, digest, size); err != nil {
			return err
		}
		counts.Objects++
		return nil
	})
	if e != nil {
		return counts, e
	}
	for _, item := range []struct {
		table    string
		expected int64
	}{{"firebase_documents", counts.Documents}, {"firebase_accounts", counts.Accounts}, {"firebase_storage_objects", counts.Objects}} {
		var actual int64
		if e = tx.QueryRow(ctx, "SELECT count(*) FROM "+pgx.Identifier{item.table}.Sanitize()+" WHERE import_id=$1", imported.ID).Scan(&actual); e != nil {
			return counts, e
		}
		if actual != item.expected {
			return counts, errors.New("unexpected historical Firebase rows")
		}
	}
	return counts, tx.Commit(ctx)
}
