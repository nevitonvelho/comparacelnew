package snapshot

import (
	"archive/zip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strconv"
)

// ExportMediaArchive streams only the immutable files referenced by a private
// metadata table; both source paths and bytes are checked without source writes.
func ExportMediaArchive(ctx context.Context, metadata, source string, output io.Writer) error {
	file, e := os.Open(metadata)
	if e != nil {
		return e
	}
	defer file.Close()
	root, e := os.OpenRoot(source)
	if e != nil {
		return e
	}
	defer root.Close()
	archive := zip.NewWriter(output)
	decoder := json.NewDecoder(file)
	seen := map[string]string{}
	for {
		if e = ctx.Err(); e != nil {
			return e
		}
		var record Record
		e = decoder.Decode(&record)
		if e == io.EOF {
			break
		}
		if e != nil {
			return e
		}
		path, e1 := text(record, "local_path")
		checksum, e2 := text(record, "sha256")
		size, e3 := text(record, "size_bytes")
		if e1 != nil || e2 != nil || e3 != nil || path == nil || checksum == nil || size == nil || !filepath.IsLocal(*path) || filepath.ToSlash(filepath.Clean(*path)) != *path || !mediaDigest.MatchString(*checksum) {
			return errors.New("invalid media plan")
		}
		length, e := strconv.ParseInt(*size, 10, 64)
		if e != nil || length < 0 || length > 128*1024*1024 {
			return errors.New("media plan size exceeds limit")
		}
		if old, ok := seen[*path]; ok {
			if old != *checksum {
				return errors.New("conflicting media plan paths")
			}
			continue
		}
		seen[*path] = *checksum
		if e = writeMediaEntry(ctx, archive, root, *path, *checksum, length); e != nil {
			return e
		}
	}
	return archive.Close()
}

func writeMediaEntry(ctx context.Context, archive *zip.Writer, root *os.Root, path, checksum string, length int64) error {
	file, e := root.Open(path)
	if e != nil {
		return e
	}
	defer file.Close()
	info, e := file.Stat()
	if e != nil || !info.Mode().IsRegular() || info.Size() != length {
		return errors.New("source media metadata differs")
	}
	header := &zip.FileHeader{Name: path, Method: zip.Store}
	header.SetMode(0600)
	writer, e := archive.CreateHeader(header)
	if e != nil {
		return e
	}
	digest := sha256.New()
	count, e := io.Copy(io.MultiWriter(writer, digest), io.LimitReader(file, length+1))
	if e != nil || count != length || hex.EncodeToString(digest.Sum(nil)) != checksum {
		return errors.New("source media checksum differs")
	}
	return ctx.Err()
}

func ExtractMediaArchive(ctx context.Context, archive, directory, snapshotDirectory string) (MediaVerification, error) {
	stats := MediaVerification{}
	reader, e := zip.OpenReader(archive)
	if e != nil {
		return stats, e
	}
	defer reader.Close()
	if e = os.Mkdir(directory, 0700); e != nil {
		return stats, e
	}
	root, e := os.OpenRoot(directory)
	if e != nil {
		return stats, e
	}
	defer root.Close()
	seen := map[string]bool{}
	var total uint64
	for _, entry := range reader.File {
		if e = ctx.Err(); e != nil {
			return stats, e
		}
		path := entry.Name
		total += entry.UncompressedSize64
		if seen[path] || !entry.Mode().IsRegular() || !filepath.IsLocal(path) || filepath.ToSlash(filepath.Clean(path)) != path || entry.UncompressedSize64 > 128*1024*1024 || total > 64*1024*1024*1024 || len(seen) > 1000000 {
			return stats, errors.New("invalid media archive entry")
		}
		seen[path] = true
		if e = root.MkdirAll(filepath.Dir(path), 0700); e != nil {
			return stats, e
		}
		in, e := entry.Open()
		if e != nil {
			return stats, e
		}
		out, e := root.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if e != nil {
			in.Close()
			return stats, e
		}
		_, copyErr := io.Copy(out, in)
		syncErr := out.Sync()
		closeIn, closeOut := in.Close(), out.Close()
		if copyErr != nil || syncErr != nil || closeIn != nil || closeOut != nil {
			return stats, errors.New("media extraction failed")
		}
	}
	return VerifyMedia(ctx, snapshotDirectory, directory)
}
