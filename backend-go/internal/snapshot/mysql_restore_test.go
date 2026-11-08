package snapshot

import (
	"encoding/base64"
	"strings"
	"testing"
	"time"
)

func TestRestoreTemporalPrecisionTimezoneAndDST(t *testing.T) {
	for _, test := range []struct{ name, kind, zone, input, output, failure string }{
		{"microseconds", "timestamp(6)", "America/Bahia", "2026-10-31 12:34:56.123456", "2026-10-31 15:34:56.123456", ""},
		{"zero-fraction", "timestamp", "UTC", "2026-10-31 12:34:00.000000", "2026-10-31 12:34:00", ""},
		{"precision-loss", "timestamp", "UTC", "2026-10-31 12:34:56.123456", "", "precision"},
		{"DST-fold", "timestamp", "America/New_York", "2026-11-01 01:30:00", "", "ambiguous"},
		{"DST-gap", "timestamp", "America/New_York", "2026-03-08 02:30:00", "", "nonexistent"},
		{"datetime-literal", "datetime", "America/New_York", "2026-11-01 01:30:00", "2026-11-01 01:30:00", ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			zone, e := time.LoadLocation(test.zone)
			if e != nil {
				t.Fatal(e)
			}
			encoded := base64.StdEncoding.EncodeToString([]byte(test.input))
			_, cells, e := mysqlRestoreCells(Table{Name: "users", Columns: []Column{{Name: "created_at", Type: test.kind}}}, Record{Cells: map[string]*string{"created_at": &encoded}}, zone)
			if test.failure != "" {
				if e == nil || !strings.Contains(e.Error(), test.failure) {
					t.Fatal("expected safety rejection", e)
				}
				return
			}
			if e != nil || cells["created_at"] == nil || *cells["created_at"] != test.output {
				t.Fatal("timestamp changed", cells, e)
			}
		})
	}
}

func TestRestoreJSONSemanticChecksNeverRelaxDocumentBytes(t *testing.T) {
	a, b := `{"n":9007199254740993,"f":1.0}`, `{"f":1,"n":9007199254740993}`
	column := Column{Name: "payload", Type: "json"}
	if !mysqlCellsEqual("firebase_accounts", column, &a, &b) {
		t.Fatal("equivalent JSON rejected")
	}
	if mysqlCellsEqual("firebase_documents", column, &a, &b) {
		t.Fatal("document payload bytes were normalized")
	}
	b = `{"n":9007199254740992,"f":1}`
	if mysqlCellsEqual("firebase_accounts", column, &a, &b) {
		t.Fatal("large integer rounded during comparison")
	}
}

func TestRestoreSchemaComparisonPreservesCollationAndDefaults(t *testing.T) {
	a := "CREATE TABLE `users` (\n `id` bigint NOT NULL AUTO_INCREMENT\n) ENGINE=InnoDB AUTO_INCREMENT=1003 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin"
	b := strings.Replace(a, " AUTO_INCREMENT=1003", "", 1)
	if normalizeMySQLDDL(a) != normalizeMySQLDDL(b) {
		t.Fatal("sequence option should not affect schema parity")
	}
	if normalizeMySQLDDL(a) == normalizeMySQLDDL(strings.Replace(a, "utf8mb4_bin", "utf8mb4_unicode_ci", 1)) {
		t.Fatal("collation mismatch ignored")
	}
	a = "CREATE TABLE `example` (\n `value` text DEFAULT 'AUTO_INCREMENT=1003'\n) ENGINE=InnoDB"
	if normalizeMySQLDDL(a) == normalizeMySQLDDL(strings.Replace(a, "1003", "1004", 1)) {
		t.Fatal("column default was normalized")
	}
	a = "CREATE TABLE `example` (\n  `value` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
	b = strings.Replace(a, "varchar(128) COLLATE", "varchar(128) CHARACTER SET utf8mb4 COLLATE", 1)
	if normalizeMySQLDDL(a) != normalizeMySQLDDL(b) {
		t.Fatal("equivalent explicit table charset rejected")
	}
	if normalizeMySQLDDL(a) == normalizeMySQLDDL(strings.Replace(b, "CHARACTER SET utf8mb4", "CHARACTER SET latin1", 1)) {
		t.Fatal("different column charset ignored")
	}
}
