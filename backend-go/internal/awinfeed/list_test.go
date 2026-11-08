package awinfeed

import (
	"bytes"
	"encoding/json"
	"os/exec"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestFeedListMatchesTypeScript(t *testing.T) {
	now := time.Date(2026, 3, 2, 12, 0, 0, 0, time.UTC)
	base := []string{"42", "7", "active", "BR", "https://productdata.awin.com/datafeed/private", "2026-03-02 12:00:00", "Loja", "1"}
	header := "Feed ID,Advertiser ID,Membership Status,Primary Region,URL,Last Imported,Feed Name,No of products\n"
	rows := []map[string]any{}
	texts := []string{}
	add := func(field int, value string) {
		v := append([]string{}, base...)
		v[field] = value
		csv := header + strings.Join(v, ",")
		texts = append(texts, csv)
		rows = append(rows, map[string]any{"text": csv, "now": now.UnixMilli(), "programmes": []Programme{{ID: 7}}})
	}
	add(0, "42")
	for i, values := range map[int][]string{0: {"", "abc", "123456789012345678901"}, 1: {"7.0", "7e0", "0x7", "0b111", "0o7", "07", "7_0", "7x", "8", "9007199254740992", "7.5", ""}, 2: {"ACTIVE", "pending", "active "}, 3: {"US", "br", "BR "}, 4: {"http://productdata.awin.com/datafeed/private", "https://evil.example/datafeed/private", "https://productdata.awin.com:443/datafeed/private", "https://user@productdata.awin.com/datafeed/private"}, 5: {"2026-02-30 12:00:00", "2026-03-01 24:00:00", "2026-03-00 12:00:00", "2026-13-01 12:00:00", "2026-03-02 13:00:00", "2026-03-02 13:00:01", "2026-02-28 12:00:00", "2026-02-28 11:59:59", "bad", ""}, 6: {strings.Repeat("a", 160)}, 7: {"-1", "abc", "0x10", "1e3", "1_0", "", " \ufeff8 "}} {
		for _, v := range values {
			add(i, v)
		}
	}
	cmd := exec.Command("node", "../../tests/awin-list-reference.mjs")
	cmd.Stdin = bytes.NewReader(mustJSON(rows))
	raw, e := cmd.Output()
	if e != nil {
		if exit, ok := e.(*exec.ExitError); ok {
			t.Fatalf("oracle %s", exit.Stderr)
		}
		t.Fatal(e)
	}
	var expected []any
	if e = json.Unmarshal(raw, &expected); e != nil {
		t.Fatal(e)
	}
	for i, text := range texts {
		feeds, e := ParseFeedList(text, now)
		filtered := []any{}
		for _, f := range feeds {
			if f.AdvertiserID != 7 {
				continue
			}
			var value map[string]any
			_ = json.Unmarshal(mustJSON(f), &value)
			value["downloadUrl"] = f.DownloadURL
			filtered = append(filtered, value)
		}
		actual := map[string]any{"value": filtered}
		if e != nil {
			actual = map[string]any{"error": true}
		}
		var normalized any
		_ = json.Unmarshal(mustJSON(actual), &normalized)
		if !reflect.DeepEqual(normalized, expected[i]) {
			t.Errorf("case %d actual %s expected %s", i, mustJSON(normalized), mustJSON(expected[i]))
		}
	}
	t.Logf("%d feed-list cases matched TypeScript", len(rows))
}
