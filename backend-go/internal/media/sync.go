package media

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"

	"github.com/jackc/pgx/v5/pgxpool"
)

type SyncStats struct{ Objects, Copied, Existing, Bytes int64 }
type object struct {
	hash, path, digest string
	size               int64
}
type contextualReader struct {
	ctx    context.Context
	reader io.Reader
}

func (r contextualReader) Read(p []byte) (int, error) {
	if e := r.ctx.Err(); e != nil {
		return 0, e
	}
	return r.reader.Read(p)
}
func checkFile(ctx context.Context, root *os.Root, obj object) error {
	file, e := root.Open(obj.path)
	if e != nil {
		return e
	}
	defer file.Close()
	info, e := file.Stat()
	if e != nil || !info.Mode().IsRegular() || info.Size() != obj.size {
		return errors.New("media file size/type differs")
	}
	digest := sha256.New()
	n, e := io.Copy(digest, contextualReader{ctx, file})
	if e != nil {
		return e
	}
	if n != obj.size || hex.EncodeToString(digest.Sum(nil)) != obj.digest {
		return errors.New("media checksum differs")
	}
	return nil
}

// SyncFiles never overwrites an existing destination. Copy installs a verified,
// fsynced temporary file via exclusive hard link; interruption is resumable.
func SyncFiles(ctx context.Context, pool *pgxpool.Pool, source, target string, copyMode, apply bool) (SyncStats, error) {
	stats := SyncStats{}
	var sourceRoot, targetRoot *os.Root
	var e error
	if copyMode {
		sourceRoot, e = os.OpenRoot(source)
		if e != nil {
			return stats, errors.New("media source unavailable")
		}
		defer sourceRoot.Close()
	}
	if !copyMode || apply {
		targetRoot, e = os.OpenRoot(target)
		if e != nil {
			return stats, errors.New("media destination must already exist")
		}
		defer targetRoot.Close()
	}
	if copyMode && apply {
		src, e1 := filepath.EvalSymlinks(source)
		dst, e2 := filepath.EvalSymlinks(target)
		if e1 != nil || e2 != nil || src == dst {
			return stats, errors.New("source and destination roots must differ")
		}
	}
	cursor := ""
	for {
		rows, e := pool.Query(ctx, "SELECT object_hash,local_path,sha256,size_bytes FROM firebase_storage_objects WHERE object_hash COLLATE \"C\">$1 COLLATE \"C\" ORDER BY object_hash COLLATE \"C\" LIMIT 500", cursor)
		if e != nil {
			return stats, e
		}
		batch := []object{}
		for rows.Next() {
			var obj object
			if e = rows.Scan(&obj.hash, &obj.path, &obj.digest, &obj.size); e != nil {
				rows.Close()
				return stats, e
			}
			batch = append(batch, obj)
		}
		e = rows.Err()
		rows.Close()
		if e != nil {
			return stats, e
		}
		if len(batch) == 0 {
			return stats, nil
		}
		for _, obj := range batch {
			if !hashPattern.MatchString(obj.hash) || !hashPattern.MatchString(obj.digest) || obj.size < 0 || !filepath.IsLocal(obj.path) || filepath.ToSlash(filepath.Clean(obj.path)) != obj.path {
				return stats, errors.New("invalid archived media metadata")
			}
			if !copyMode {
				if e = checkFile(ctx, targetRoot, obj); e != nil {
					return stats, errors.New("destination media verification failed")
				}
				stats.Existing++
			} else if !apply {
				if e = checkFile(ctx, sourceRoot, obj); e != nil {
					return stats, errors.New("source media verification failed")
				}
			} else {
				e = checkFile(ctx, targetRoot, obj)
				if e == nil {
					stats.Existing++
				} else if !errors.Is(e, os.ErrNotExist) {
					return stats, errors.New("existing destination media differs; refusing overwrite")
				} else {
					if e = copyObject(ctx, sourceRoot, targetRoot, obj); e != nil {
						return stats, e
					}
					stats.Copied++
				}
			}
			stats.Objects++
			stats.Bytes += obj.size
			cursor = obj.hash
		}
	}
}
func copyObject(ctx context.Context, source, target *os.Root, obj object) error {
	input, e := source.Open(obj.path)
	if e != nil {
		return errors.New("source media missing")
	}
	defer input.Close()
	info, e := input.Stat()
	if e != nil || !info.Mode().IsRegular() || info.Size() != obj.size {
		return errors.New("source media size/type differs")
	}
	if e = target.MkdirAll(".migration-staging", 0700); e != nil {
		return e
	}
	if e = target.MkdirAll(filepath.Dir(obj.path), 0750); e != nil {
		return e
	}
	var random [20]byte
	if _, e = rand.Read(random[:]); e != nil {
		return e
	}
	temporary := ".migration-staging/" + hex.EncodeToString(random[:])
	output, e := target.OpenFile(temporary, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if e != nil {
		return e
	}
	defer target.Remove(temporary)
	digest := sha256.New()
	n, copyErr := io.Copy(io.MultiWriter(output, digest), io.LimitReader(contextualReader{ctx, input}, obj.size+1))
	syncErr := output.Sync()
	closeErr := output.Close()
	if copyErr != nil || syncErr != nil || closeErr != nil || n != obj.size || hex.EncodeToString(digest.Sum(nil)) != obj.digest {
		return errors.New("media copy or checksum verification failed")
	}
	if e = target.Link(temporary, obj.path); e != nil {
		if errors.Is(e, os.ErrExist) {
			if e = checkFile(ctx, target, obj); e == nil {
				return nil
			}
		}
		return errors.New("exclusive media installation failed")
	}
	return nil
}
