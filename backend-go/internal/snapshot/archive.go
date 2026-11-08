package snapshot

import (
	"archive/zip"
	"compress/flate"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
)

type exportFile interface {
	io.WriteCloser
	Sync() error
}
type exportDestination interface {
	prepare() error
	create(string) (exportFile, error)
	manifest([]byte) error
}
type directoryDestination struct{ directory string }

func (d directoryDestination) prepare() error { return os.Mkdir(d.directory, 0700) }
func (d directoryDestination) create(name string) (exportFile, error) {
	return os.OpenFile(filepath.Join(d.directory, name), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
}
func (d directoryDestination) manifest(raw []byte) error {
	if e := os.WriteFile(filepath.Join(d.directory, "manifest.json.tmp"), raw, 0600); e != nil {
		return e
	}
	return os.Rename(filepath.Join(d.directory, "manifest.json.tmp"), filepath.Join(d.directory, "manifest.json"))
}

type zipDestination struct{ writer *zip.Writer }
type zipFile struct{ io.Writer }

func (f zipFile) Close() error          { return nil }
func (f zipFile) Sync() error           { return nil }
func (d zipDestination) prepare() error { return nil }
func (d zipDestination) create(name string) (exportFile, error) {
	header := &zip.FileHeader{Name: name, Method: zip.Deflate}
	header.SetMode(0600)
	w, e := d.writer.CreateHeader(header)
	return zipFile{w}, e
}
func (d zipDestination) manifest(raw []byte) error {
	w, e := d.create("manifest.json")
	if e != nil {
		return e
	}
	_, e = w.Write(raw)
	return e
}

// ExportArchive streams one consistent read-only MySQL snapshot to the writer;
// no intermediate dump is stored on the source server. On failure the archive
// is incomplete and must not be promoted to a verified snapshot.
func ExportArchive(ctx context.Context, dsn string, output io.Writer) (Manifest, error) {
	w := zip.NewWriter(output)
	w.RegisterCompressor(zip.Deflate, func(out io.Writer) (io.WriteCloser, error) { return flate.NewWriter(out, flate.BestSpeed) })
	manifest, e := exportSnapshot(ctx, dsn, zipDestination{w})
	if e != nil {
		return manifest, e
	}
	return manifest, w.Close()
}

// ExtractArchive accepts only snapshot files at the archive root, never follows
// archive paths, and verifies all table checksums before returning success.
func ExtractArchive(archive, directory string) (Manifest, string, error) {
	reader, e := zip.OpenReader(archive)
	if e != nil {
		return Manifest{}, "", e
	}
	defer reader.Close()
	if e = os.Mkdir(directory, 0700); e != nil {
		return Manifest{}, "", e
	}
	seen := map[string]bool{}
	var total uint64
	for _, entry := range reader.File {
		name := entry.Name
		if seen[name] || !entry.Mode().IsRegular() || name != "manifest.json" && (filepath.Ext(name) != ".ndjson" || !identifier.MatchString(name[:len(name)-len(".ndjson")])) {
			return Manifest{}, "", errors.New("invalid snapshot archive entry")
		}
		seen[name] = true
		total += entry.UncompressedSize64
		if len(seen) > 256 || entry.UncompressedSize64 > 32*1024*1024*1024 || total > 64*1024*1024*1024 || name == "manifest.json" && entry.UncompressedSize64 > 16*1024*1024 {
			return Manifest{}, "", errors.New("snapshot archive exceeds extraction limits")
		}
		in, e := entry.Open()
		if e != nil {
			return Manifest{}, "", e
		}
		out, e := os.OpenFile(filepath.Join(directory, name), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if e != nil {
			in.Close()
			return Manifest{}, "", e
		}
		_, copyErr := io.Copy(out, in)
		closeIn, closeOut := in.Close(), out.Close()
		if copyErr != nil || closeIn != nil || closeOut != nil {
			return Manifest{}, "", errors.New("snapshot archive extraction failed")
		}
	}
	manifest, id, e := Read(directory)
	if e != nil {
		return manifest, "", e
	}
	if len(seen) != len(manifest.Tables)+1 {
		return manifest, "", errors.New("snapshot archive has unexpected entries")
	}
	return manifest, id, nil
}
