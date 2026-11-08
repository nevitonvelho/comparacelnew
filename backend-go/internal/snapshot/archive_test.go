package snapshot

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

func TestSnapshotArchiveRejectsPathsAndDuplicateEntries(t *testing.T) {
	for _, names := range [][]string{{"../escape.ndjson"}, {"table.ndjson", "table.ndjson"}, {"/absolute.ndjson"}, {"nested/table.ndjson"}} {
		var buffer bytes.Buffer
		writer := zip.NewWriter(&buffer)
		for _, name := range names {
			entry, e := writer.Create(name)
			if e != nil {
				t.Fatal(e)
			}
			if _, e = entry.Write([]byte("{}\n")); e != nil {
				t.Fatal(e)
			}
		}
		if e := writer.Close(); e != nil {
			t.Fatal(e)
		}
		parent := t.TempDir()
		archive := filepath.Join(parent, "input.zip")
		if e := os.WriteFile(archive, buffer.Bytes(), 0600); e != nil {
			t.Fatal(e)
		}
		if _, _, e := ExtractArchive(archive, filepath.Join(parent, "output")); e == nil {
			t.Fatal("unsafe snapshot archive accepted", names)
		}
		if _, e := os.Stat(filepath.Join(parent, "escape.ndjson")); !os.IsNotExist(e) {
			t.Fatal("archive escaped destination")
		}
	}
}
