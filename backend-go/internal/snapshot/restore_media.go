package snapshot

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
)

type MediaVerification struct{ Objects, Bytes int64 }

var mediaDigest = regexp.MustCompile(`^[a-f0-9]{64}$`)

// VerifyMedia validates the restored files against the candidate itself, rather
// than a PG database which could have changed since the snapshot was exported.
func VerifyMedia(ctx context.Context, directory, mediaRoot string) (MediaVerification, error) {
	manifest, _, e := Read(directory)
	if e != nil {
		return MediaVerification{}, e
	}
	return verifyCandidateMedia(ctx, directory, mediaRoot, manifest)
}

func verifyCandidateMedia(ctx context.Context, directory, mediaRoot string, manifest Manifest) (MediaVerification, error) {
	stats := MediaVerification{}
	for _, table := range manifest.Tables {
		if table.Name != "firebase_storage_objects" || table.Rows == 0 {
			continue
		}
		if mediaRoot == "" {
			return stats, errors.New("restored media root required for nonempty media snapshot")
		}
		root, e := os.OpenRoot(mediaRoot)
		if e != nil {
			return stats, errors.New("restored media root unavailable")
		}
		defer root.Close()
		count, digest, e := walk(directory, table, func(record Record) error {
			if e := ctx.Err(); e != nil {
				return e
			}
			path, e1 := text(record, "local_path")
			checksum, e2 := text(record, "sha256")
			size, e3 := text(record, "size_bytes")
			if e1 != nil || e2 != nil || e3 != nil || path == nil || checksum == nil || size == nil || !filepath.IsLocal(*path) || filepath.ToSlash(filepath.Clean(*path)) != *path || !mediaDigest.MatchString(*checksum) {
				return errors.New("invalid candidate media metadata")
			}
			length, e := strconv.ParseInt(*size, 10, 64)
			if e != nil || length < 0 {
				return errors.New("invalid candidate media size")
			}
			file, e := root.Open(*path)
			if e != nil {
				return errors.New("candidate media file missing")
			}
			defer file.Close()
			info, e := file.Stat()
			if e != nil || !info.Mode().IsRegular() || info.Size() != length {
				return errors.New("candidate media file type/size differs")
			}
			hash := sha256.New()
			n, e := io.Copy(hash, io.LimitReader(file, length+1))
			if e != nil || n != length || hex.EncodeToString(hash.Sum(nil)) != *checksum {
				return errors.New("candidate media checksum differs")
			}
			stats.Objects++
			stats.Bytes += n
			return ctx.Err()
		})
		if e != nil || count != table.Rows || digest != table.SHA256 {
			if e == nil {
				e = errors.New("candidate media metadata changed")
			}
			return stats, e
		}
	}
	return stats, nil
}
