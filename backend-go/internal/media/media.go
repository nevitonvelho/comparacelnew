package media

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "golang.org/x/image/webp"
)

type Service struct {
	Pool         *pgxpool.Pool
	Root, Origin string
}
type Upload struct {
	Name        string `json:"name"`
	Bytes       string `json:"bytes"`
	ContentType string `json:"contentType"`
}

var namePattern = regexp.MustCompile(`^products/(admin|import)/[a-zA-Z0-9-]{1,80}\.(png|jpe?g|webp)$`)
var hashPattern = regexp.MustCompile(`^[a-f0-9]{64}$`)

func (s *Service) Upload(ctx context.Context, input Upload) (string, error) {
	if !namePattern.MatchString(input.Name) || len(input.Bytes) > 7*1024*1024 {
		return "", &documents.Error{Status: 422, Message: "Invalid image"}
	}
	data, e := base64.StdEncoding.DecodeString(input.Bytes)
	if e != nil || len(data) == 0 || len(data) > 5*1024*1024 {
		return "", &documents.Error{Status: 422, Message: "Invalid image"}
	}
	_, format, e := image.DecodeConfig(bytes.NewReader(data))
	mime := map[string]string{"png": "image/png", "jpeg": "image/jpeg", "webp": "image/webp"}[format]
	if e != nil || mime == "" || mime != input.ContentType {
		return "", &documents.Error{Status: 422, Message: "Invalid image type"}
	}
	tx, e := s.Pool.Begin(ctx)
	if e != nil {
		return "", e
	}
	defer tx.Rollback(ctx)
	if _, e = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1,0))", input.Name); e != nil {
		return "", e
	}
	q := dbgen.New(tx)
	digest := documents.Hash(string(data))
	existing, e := q.FindMediaByName(ctx, input.Name)
	if e == nil {
		if existing.Sha256 != digest {
			return "", &documents.Error{Status: 409, Message: "Image name already contains different bytes"}
		}
		return s.Origin + "/api/v1/media/" + existing.ObjectHash, nil
	}
	if !errors.Is(e, pgx.ErrNoRows) {
		return "", e
	}
	importID, e := q.LatestImport(ctx)
	if errors.Is(e, pgx.ErrNoRows) {
		return "", &documents.Error{Status: 503, Message: "Initial data import required."}
	}
	if e != nil {
		return "", e
	}
	hash := documents.Hash("local\x00" + input.Name + "\x00" + digest)
	relative := "uploads/" + hash
	root, e := os.OpenRoot(s.Root)
	if e != nil {
		return "", e
	}
	defer root.Close()
	if e = root.Mkdir("uploads", 0750); e != nil && !errors.Is(e, os.ErrExist) {
		return "", e
	}
	file, e := root.OpenFile(relative, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0640)
	if errors.Is(e, os.ErrExist) {
		existing, e := root.ReadFile(relative)
		if e != nil || documents.Hash(string(existing)) != digest {
			return "", errors.New("existing media differs from upload")
		}
	} else if e != nil {
		return "", e
	} else {
		_, e = file.Write(data)
		if e == nil {
			e = file.Sync()
		}
		closeErr := file.Close()
		if e != nil {
			return "", e
		}
		if closeErr != nil {
			return "", closeErr
		}
	}
	e = q.InsertMedia(ctx, dbgen.InsertMediaParams{ObjectHash: hash, ObjectName: input.Name, LocalPath: relative, Sha256: digest, SizeBytes: int64(len(data)), ContentType: pgtype.Text{String: mime, Valid: true}, ImportID: importID})
	if e != nil {
		return "", e
	}
	if e = tx.Commit(ctx); e != nil {
		return "", e
	}
	return s.Origin + "/api/v1/media/" + hash, nil
}
func (s *Service) Map(ctx context.Context, names []string) (any, error) {
	if len(names) > 200 {
		return nil, &documents.Error{Status: 422, Message: "Too many image names"}
	}
	rows, e := dbgen.New(s.Pool).MapMedia(ctx, names)
	if e != nil {
		return nil, e
	}
	if len(rows) == 0 {
		return []any{}, nil
	}
	images := map[string]string{}
	for _, row := range rows {
		images[row.ObjectName] = s.Origin + "/api/v1/media/" + row.ObjectHash
	}
	return images, nil
}

type File struct {
	Reader io.ReadSeekCloser
	Size   int64
	MIME   string
	Name   string
}

func (s *Service) Open(ctx context.Context, hash string) (File, error) {
	notFound := &documents.Error{Status: 404, Message: "Not Found"}
	if !hashPattern.MatchString(hash) {
		return File{}, notFound
	}
	row, e := dbgen.New(s.Pool).FindMedia(ctx, hash)
	if errors.Is(e, pgx.ErrNoRows) {
		return File{}, notFound
	}
	if e != nil {
		return File{}, e
	}
	allowed := map[string]bool{"image/jpeg": true, "image/png": true, "image/webp": true, "image/gif": true, "image/avif": true}
	if !strings.HasPrefix(row.ObjectName, "products/") || !allowed[row.ContentType.String] || filepath.IsAbs(row.LocalPath) {
		return File{}, notFound
	}
	root, e := os.OpenRoot(s.Root)
	if e != nil {
		return File{}, notFound
	}
	defer root.Close()
	file, e := root.Open(row.LocalPath)
	if e != nil {
		return File{}, notFound
	}
	info, e := file.Stat()
	if e != nil || !info.Mode().IsRegular() {
		file.Close()
		return File{}, notFound
	}
	return File{file, info.Size(), row.ContentType.String, filepath.Base(row.ObjectName)}, nil
}
