package offercleanup

import (
	"bytes"
	"encoding/json"
	"os/exec"
	"reflect"
	"testing"
	"time"

	"comparacel/backend/internal/documents"
)

func TestReconcileAgainstCurrentTypeScript(t *testing.T) {
	now := time.Date(2026, 10, 31, 12, 0, 0, 123000000, time.UTC)
	cutoff := now.Add(-60 * 24 * time.Hour)
	good := map[string]any{"id": "good", "url": "https://example.test/p", "priceCents": json.Number("12345"), "is_available": true, "custom": map[string]any{"keep": true}}
	var cases []map[string]any
	for _, since := range []any{nil, json.Number("0"), json.Number("1790000000000"), cutoff.UnixMilli(), cutoff.Add(time.Millisecond).UnixMilli(), cutoff.Format(time.RFC3339Nano), map[string]any{documents.Timestamp: cutoff.Format(time.RFC3339Nano)}, map[string]any{"seconds": cutoff.Unix(), "nanoseconds": 999999999}, map[string]any{"_seconds": cutoff.Unix()}} {
		for _, available := range []any{nil, false, true, "true"} {
			for _, price := range []any{nil, json.Number("0"), json.Number("-1"), json.Number("15000"), "15000"} {
				offer := map[string]any{"id": "bad", "url": " https://example.test/offer ", "priceCents": price, "is_available": available, "unavailableSince": since, "preserve": "yes"}
				cases = append(cases, map[string]any{"now": now.UnixMilli(), "data": map[string]any{"offers": []any{offer, good}, "isActive": true, "is_active": true, "bestPriceCents": json.Number("12345")}})
			}
		}
	}
	for _, offers := range []any{nil, []any{}, []any{good}, "not-an-array"} {
		for _, active := range []any{false, true, "true", nil} {
			cases = append(cases, map[string]any{"now": now.UnixMilli(), "data": map[string]any{"offers": offers, "isActive": active}})
		}
	}
	for _, url := range []any{"", " \ufeff\t\u2028", "\u0085", "https://example.test/p", nil, json.Number("123")} {
		cases = append(cases, map[string]any{"now": now.UnixMilli(), "data": map[string]any{"offers": []any{map[string]any{"is_available": true, "url": url, "priceCents": json.Number("100")}}, "isActive": true}})
	}
	input := documents.JSON(cases)
	command := exec.Command("node", "../../tests/cleanup-reference.mjs")
	command.Stdin = bytes.NewReader(input)
	output, e := command.Output()
	if e != nil {
		t.Fatalf("TypeScript oracle: %v", e)
	}
	var expected []any
	if e = json.Unmarshal(output, &expected); e != nil {
		t.Fatal(e)
	}
	for i, row := range cases {
		data := row["data"].(map[string]any)
		before := documents.JSON(data)
		actual, e := Reconcile(data, now)
		if e != nil {
			t.Fatalf("case %d: %v", i, e)
		}
		var normalized any
		if e = json.Unmarshal(documents.JSON(actual), &normalized); e != nil {
			t.Fatal(e)
		}
		if !reflect.DeepEqual(normalized, expected[i]) {
			t.Fatalf("case %d differs\ngot %s\nwant %s", i, documents.JSON(normalized), documents.JSON(expected[i]))
		}
		if !bytes.Equal(before, documents.JSON(data)) {
			t.Fatal("input mutated")
		}
	}
	t.Logf("%d differential cases passed", len(cases))
}

func TestUnrecognizedDateAndMalformedOfferRefuseMutation(t *testing.T) {
	for _, offers := range []any{[]any{nil}, []any{map[string]any{"unavailableSince": "01/02/03"}}} {
		if _, e := Reconcile(map[string]any{"offers": offers}, time.Now()); e == nil {
			t.Fatal("unsafe input accepted")
		}
	}
}
