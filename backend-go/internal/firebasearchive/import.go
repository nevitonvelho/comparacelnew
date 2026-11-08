package firebasearchive

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/url"
	"os"
	"path"
	"reflect"
	"strings"
	"time"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

func GuardDestination(dsn, expected string) error {
	u, e := url.Parse(dsn)
	if e != nil || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost" && u.Hostname() != "::1") || !strings.HasSuffix(expected, "_test") || u.Path != "/"+expected || u.Query().Get("host") != "" {
		return errors.New("historical import requires confirmed loopback *_test database")
	}
	return nil
}
func timestamp(t time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: t.UTC().Truncate(time.Second), Valid: true}
}
func nullable(record map[string]any, key string) (pgtype.Text, error) {
	value, ok := record[key]
	if !ok || value == nil {
		return pgtype.Text{}, nil
	}
	s, ok := value.(string)
	if !ok {
		return pgtype.Text{}, errors.New("invalid Firebase string field")
	}
	return pgtype.Text{String: s, Valid: true}, nil
}
func boolean(record map[string]any, key string) (bool, error) {
	value, ok := record[key]
	if !ok || value == nil {
		return false, nil
	}
	b, ok := value.(bool)
	if !ok {
		return false, errors.New("invalid Firebase boolean field")
	}
	return b, nil
}

// Import accepts only an empty schema. Media copies are immutable; a rolled-back
// SQL import may leave verified private files that a later retry can reuse.
func Import(ctx context.Context, pool *pgxpool.Pool, a *Archive, mediaRoot string, now time.Time) (Counts, error) {
	var counts Counts
	if now.IsZero() {
		return counts, errors.New("historical import clock required")
	}
	root, e := os.OpenRoot(mediaRoot)
	if e != nil {
		return counts, e
	}
	defer root.Close()
	tx, e := pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if e != nil {
		return counts, e
	}
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)
	if e = q.LockJobKey(ctx, "firebase-archive-import"); e != nil {
		return counts, e
	}
	if existing, findErr := q.FindFirebaseArchiveImport(ctx, a.Checksum); findErr == nil {
		if !existing.CompletedAt.Valid {
			return counts, errors.New("unfinished Firebase import")
		}
		if e = tx.Rollback(ctx); e != nil {
			return counts, e
		}
		return Verify(ctx, pool, a, mediaRoot)
	} else if !errors.Is(findErr, pgx.ErrNoRows) {
		return counts, findErr
	}
	rows, e := tx.Query(ctx, "SELECT tablename FROM pg_tables WHERE schemaname=current_schema() AND tablename<>'schema_migrations'")
	if e != nil {
		return counts, e
	}
	var tables []string
	for rows.Next() {
		var name string
		if e = rows.Scan(&name); e != nil {
			rows.Close()
			return counts, e
		}
		tables = append(tables, name)
	}
	e = rows.Err()
	rows.Close()
	if e != nil {
		return counts, e
	}
	for _, table := range tables {
		var occupied bool
		if e = tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM "+pgx.Identifier{table}.Sanitize()+" LIMIT 1)").Scan(&occupied); e != nil {
			return counts, e
		}
		if occupied {
			return counts, errors.New("historical destination is not empty")
		}
	}
	id, e := q.BeginFirebaseArchiveImport(ctx, dbgen.BeginFirebaseArchiveImportParams{Checksum: a.Checksum, SourceProject: a.Manifest.ProjectID, Manifest: a.Raw, CreatedAt: timestamp(now)})
	if e != nil {
		return counts, e
	}
	collections := map[string]int64{}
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
		if err = documents.ImportHistoricalPayload(ctx, tx, p, string(raw), id); err != nil {
			return err
		}
		counts.Documents++
		collections[parts[len(parts)-2]]++
		if len(parts) == 2 && parts[0] == "products" {
			counts.Products++
		}
		if len(parts) == 4 && parts[0] == "users" && documents.Groups[parts[2]] {
			counts.LibraryEntries++
		}
		return nil
	})
	if e != nil {
		return counts, e
	}
	if !reflect.DeepEqual(collections, a.Manifest.Counts) {
		return counts, errors.New("Firebase collection counts differ")
	}
	e = a.Records(ctx, "auth.ndjson", func(raw []byte, record map[string]any) error {
		uid := text(record, "uid")
		if uid == "" {
			return errors.New("missing Firebase UID")
		}
		email, err := nullable(record, "email")
		if err != nil {
			return err
		}
		photo, err := nullable(record, "photoURL")
		if err != nil {
			return err
		}
		name, err := nullable(record, "displayName")
		if err != nil {
			return err
		}
		disabled, err := boolean(record, "disabled")
		if err != nil {
			return err
		}
		verified, err := boolean(record, "emailVerified")
		if err != nil {
			return err
		}
		created, err := accountCreated(record, now)
		if err != nil {
			return err
		}
		claims := record["customClaims"]
		if claims == nil {
			claims = map[string]any{}
		}
		verifiedAt := pgtype.Timestamptz{}
		if verified {
			verifiedAt = timestamp(now)
		}
		if err = q.InsertFirebaseArchiveAccount(ctx, dbgen.InsertFirebaseArchiveAccountParams{Uid: uid, Payload: raw, ImportID: id}); err != nil {
			return err
		}
		err = q.InsertFirebaseArchiveUser(ctx, dbgen.InsertFirebaseArchiveUserParams{FirebaseUid: pgtype.Text{String: uid, Valid: true}, Name: name.String, Email: email, EmailVerifiedAt: verifiedAt, Disabled: disabled, PhotoUrl: photo, FirebaseClaims: documents.JSON(claims), CreatedAt: timestamp(created), UpdatedAt: timestamp(now)})
		if err == nil {
			counts.Accounts++
		}
		return err
	})
	if e != nil {
		return counts, e
	}
	if e = identity.RebuildEmailKeys(ctx, tx); e != nil {
		return counts, e
	}
	e = a.Records(ctx, "storage.ndjson", func(_ []byte, record map[string]any) error {
		blob, digest, size, err := blobInfo(record)
		if err != nil {
			return err
		}
		bucket, name, generation := text(record, "bucket"), text(record, "name"), text(record, "generation")
		if bucket == "" || name == "" || generation == "" {
			return errors.New("missing Firebase Storage identity")
		}
		relative := "firebase/" + a.Checksum + "/" + blob
		if err = copyBlob(ctx, a, root, blob, relative, digest, size); err != nil {
			return err
		}
		metadata := object(record, "metadata")
		mime, err := nullable(metadata, "contentType")
		if err != nil {
			return err
		}
		err = q.InsertFirebaseArchiveObject(ctx, dbgen.InsertFirebaseArchiveObjectParams{ObjectHash: documents.Hash(bucket + "\x00" + name + "\x00" + generation), Bucket: bucket, ObjectName: name, Generation: generation, LocalPath: relative, Sha256: digest, SizeBytes: size, ContentType: mime, Payload: documents.JSON(metadata), ImportID: id})
		if err == nil {
			counts.Objects++
		}
		return err
	})
	if e != nil {
		return counts, e
	}
	if e = q.FinishFirebaseArchiveImport(ctx, dbgen.FinishFirebaseArchiveImportParams{ID: id, Counts: documents.JSON(counts), CompletedAt: timestamp(now)}); e != nil {
		return counts, e
	}
	if e = tx.Commit(ctx); e != nil {
		return counts, e
	}
	return counts, nil
}

func accountCreated(record map[string]any, fallback time.Time) (time.Time, error) {
	value := text(object(record, "metadata"), "creationTime")
	if value == "" {
		return fallback.UTC().Truncate(time.Second), nil
	}
	for _, format := range []string{time.RFC3339Nano, time.RFC1123, time.RFC1123Z} {
		if parsed, e := time.Parse(format, value); e == nil {
			return parsed.UTC().Truncate(time.Second), nil
		}
	}
	return time.Time{}, errors.New("unsupported Firebase account creation timestamp")
}

func copyBlob(ctx context.Context, a *Archive, root *os.Root, source, destination, expected string, size int64) error {
	if e := ctx.Err(); e != nil {
		return e
	}
	if e := root.MkdirAll(path.Dir(destination), 0700); e != nil {
		return e
	}
	out, e := root.OpenFile(destination, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if errors.Is(e, os.ErrExist) {
		return verifyFile(ctx, root, destination, expected, size)
	}
	if e != nil {
		return e
	}
	finished := false
	defer func() {
		out.Close()
		if !finished {
			root.Remove(destination)
		}
	}()
	in, e := a.Root.Open(source)
	if e != nil {
		return e
	}
	defer in.Close()
	h := sha256.New()
	n, e := io.Copy(io.MultiWriter(out, h), &contextReader{ctx: ctx, reader: io.LimitReader(in, size+1)})
	if e != nil || n != size || hex.EncodeToString(h.Sum(nil)) != expected {
		return errors.New("Firebase media copy mismatch")
	}
	if e = out.Sync(); e != nil {
		return e
	}
	finished = true
	return out.Close()
}

type contextReader struct {
	ctx    context.Context
	reader io.Reader
}

func (r *contextReader) Read(b []byte) (int, error) {
	if e := r.ctx.Err(); e != nil {
		return 0, e
	}
	return r.reader.Read(b)
}
func verifyFile(ctx context.Context, root *os.Root, name, digest string, size int64) error {
	f, e := root.Open(name)
	if e != nil {
		return e
	}
	defer f.Close()
	info, e := f.Stat()
	if e != nil || !info.Mode().IsRegular() || info.Size() != size {
		return errors.New("restored Firebase media size mismatch")
	}
	h := sha256.New()
	if _, e = io.Copy(h, &contextReader{ctx: ctx, reader: f}); e != nil {
		return e
	}
	if hex.EncodeToString(h.Sum(nil)) != digest {
		return errors.New("restored Firebase media checksum mismatch")
	}
	return nil
}
