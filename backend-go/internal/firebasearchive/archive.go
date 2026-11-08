// Package firebasearchive reads the original comparacel-firebase-v1 export.
// This format is distinct from the current MySQL snapshot format.
package firebasearchive

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"comparacel/backend/internal/documents"
)

type File struct {
	SHA256  string `json:"sha256"`
	Records int64  `json:"records"`
}
type Manifest struct {
	Format      string           `json:"format"`
	CompletedAt string           `json:"completedAt"`
	ProjectID   string           `json:"projectId"`
	DatabaseID  string           `json:"databaseId"`
	Files       map[string]File  `json:"files"`
	Counts      map[string]int64 `json:"counts"`
}
type Archive struct {
	Root     *os.Root
	Manifest Manifest
	Raw      []byte
	Checksum string
}
type Counts struct {
	Documents      int64 `json:"documents"`
	Accounts       int64 `json:"accounts"`
	Objects        int64 `json:"objects"`
	Products       int64 `json:"products"`
	LibraryEntries int64 `json:"library_entries"`
}

var digestPattern = regexp.MustCompile(`^[a-f0-9]{64}$`)
var blobPattern = regexp.MustCompile(`^blobs/[a-f0-9]{64}\.bin$`)

func Open(ctx context.Context, directory string) (*Archive, error) {
	root, e := os.OpenRoot(directory)
	if e != nil {
		return nil, e
	}
	a := &Archive{Root: root}
	failed := true
	defer func() {
		if failed {
			root.Close()
		}
	}()
	f, e := root.Open("manifest.json")
	if e != nil {
		return nil, e
	}
	a.Raw, e = io.ReadAll(io.LimitReader(f, 16*1024*1024+1))
	f.Close()
	if e != nil || len(a.Raw) > 16*1024*1024 {
		return nil, errors.New("invalid Firebase manifest size")
	}
	if e = documents.DecodeJSON(a.Raw, &a.Manifest); e != nil {
		return nil, e
	}
	m := a.Manifest
	if m.Format != "comparacel-firebase-v1" || m.CompletedAt == "" || m.ProjectID == "" || m.DatabaseID == "" || strings.ContainsAny(m.ProjectID+m.DatabaseID, "/\x00\r\n") || m.Counts == nil {
		return nil, errors.New("incomplete or unsupported Firebase archive")
	}
	if _, e = time.Parse(time.RFC3339Nano, m.CompletedAt); e != nil {
		return nil, errors.New("invalid Firebase completion timestamp")
	}
	a.Checksum = documents.Hash(string(a.Raw))
	for _, name := range []string{"firestore.ndjson", "auth.ndjson", "storage.ndjson"} {
		expected, ok := m.Files[name]
		if !ok || !digestPattern.MatchString(expected.SHA256) || expected.Records < 0 {
			return nil, errors.New("invalid Firebase file manifest")
		}
		if e = a.Records(ctx, name, func(raw []byte, record map[string]any) error {
			if name == "storage.ndjson" {
				return a.VerifyBlob(ctx, record)
			}
			return nil
		}); e != nil {
			return nil, e
		}
	}
	failed = false
	return a, nil
}
func (a *Archive) Close() error { return a.Root.Close() }
func (a *Archive) Records(ctx context.Context, name string, visit func([]byte, map[string]any) error) error {
	expected, ok := a.Manifest.Files[name]
	if !ok || !strings.HasSuffix(name, ".ndjson") || strings.Contains(name, "/") {
		return errors.New("unknown Firebase file")
	}
	f, e := a.Root.Open(name)
	if e != nil {
		return e
	}
	defer f.Close()
	hash := sha256.New()
	scan := bufio.NewScanner(io.TeeReader(f, hash))
	scan.Buffer(make([]byte, 64*1024), 32*1024*1024)
	var count int64
	for scan.Scan() {
		if e = ctx.Err(); e != nil {
			return e
		}
		raw := scan.Bytes()
		if len(strings.TrimSpace(string(raw))) == 0 {
			continue
		}
		var record map[string]any
		if e = documents.DecodeJSON(raw, &record); e != nil || record == nil {
			return errors.New("invalid Firebase record")
		}
		if e = visit(raw, record); e != nil {
			return e
		}
		count++
	}
	if e = scan.Err(); e != nil {
		return e
	}
	if count != expected.Records || hex.EncodeToString(hash.Sum(nil)) != expected.SHA256 {
		return errors.New("Firebase file count/checksum mismatch")
	}
	return nil
}
func text(record map[string]any, key string) string { s, _ := record[key].(string); return s }
func object(record map[string]any, key string) map[string]any {
	m, _ := record[key].(map[string]any)
	return m
}
func blobInfo(record map[string]any) (string, string, int64, error) {
	path, sha := text(record, "relativePath"), text(record, "sha256")
	size := object(record, "metadata")["size"]
	var decimal string
	switch n := size.(type) {
	case string:
		decimal = n
	case json.Number:
		decimal = string(n)
	}
	length, e := strconv.ParseInt(decimal, 10, 64)
	if e != nil || length < 0 || !blobPattern.MatchString(path) || !digestPattern.MatchString(sha) {
		return "", "", 0, errors.New("invalid Firebase blob metadata")
	}
	return path, sha, length, nil
}
func (a *Archive) VerifyBlob(ctx context.Context, record map[string]any) error {
	path, expected, size, e := blobInfo(record)
	if e != nil {
		return e
	}
	f, e := a.Root.Open(path)
	if e != nil {
		return e
	}
	defer f.Close()
	info, e := f.Stat()
	if e != nil || !info.Mode().IsRegular() || info.Size() != size {
		return errors.New("Firebase blob size/type mismatch")
	}
	h := sha256.New()
	buffer := make([]byte, 64*1024)
	for {
		if e = ctx.Err(); e != nil {
			return e
		}
		n, readErr := f.Read(buffer)
		if n > 0 {
			h.Write(buffer[:n])
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			return readErr
		}
	}
	if hex.EncodeToString(h.Sum(nil)) != expected {
		return errors.New("Firebase blob checksum mismatch")
	}
	return nil
}
