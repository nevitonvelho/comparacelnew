package documents

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestValuesPreserveUnknownFieldsAndDistinguishEmptyObjectsArraysNullAndIntegers(t *testing.T) {
	payload := `{"fields":{"large":{"integerValue":"9007199254740993"},"emptyObject":{"mapValue":{"fields":{}}},"emptyArray":{"arrayValue":{"values":[]}},"null":{"nullValue":null},"time":{"timestampValue":"2026-10-30T00:00:00.000000Z"},"bytes":{"bytesValue":"AAEC"},"nested":{"mapValue":{"fields":{"name":{"stringValue":"ação / 中文"}}}}}}`
	data, e := DecodeFields(payload, nil, true)
	if e != nil {
		t.Fatal(e)
	}
	if data["large"] != json.Number("9007199254740993") {
		t.Fatal("large integer lost precision")
	}
	if _, ok := data["emptyObject"].(map[string]any); !ok {
		t.Fatal("empty object changed")
	}
	if _, ok := data["emptyArray"].([]any); !ok {
		t.Fatal("empty array changed")
	}
	if data["null"] != nil {
		t.Fatal("null changed")
	}
	if _, ok := data["time"].(map[string]any); !ok {
		t.Fatal("wire timestamp missing marker")
	}
	selected, e := DecodeFields(payload, []string{}, true)
	if e != nil || len(selected) != 0 {
		t.Fatal("empty field mask must retain empty object")
	}
	if _, e = DecodeFields(`{"fields":{"x":{"unexpectedType":123}}}`, nil, true); e == nil {
		t.Fatal("unknown typed fields cannot be dropped")
	}
}
func TestPathsAndInvalidJSONFailBeforeDatabase(t *testing.T) {
	for _, path := range []string{"products", "products/../a/b", "products/", "products/a\x00", "products/" + strings.Repeat("x", 401)} {
		if _, e := Path(path, false); e == nil {
			t.Fatalf("accepted invalid path %q", path)
		}
	}
	for _, raw := range []string{`{} {}`, `{} garbage`, `{"a":1`} {
		var value any
		if DecodeJSON([]byte(raw), &value) == nil {
			t.Fatalf("accepted malformed JSON %q", raw)
		}
	}
}

// Golden bytes measured against PHP json_encode and MySQL 8.4 CAST(... AS JSON).
// A semantic JSON comparison cannot protect optimistic concurrency hashes.
func TestLegacyNumericAndEmptyMapSerialization(t *testing.T) {
	for _, test := range []struct{ input, php, stored string }{
		{"1.0", "1", "1"}, {"-0.0", "-0", "0"}, {"1e-7", "1.0e-7", "0.0000001"}, {"1e-6", "1.0e-6", "0.000001"}, {"1e-5", "1.0e-5", "0.00001"}, {"1e-4", "0.0001", "0.0001"}, {"1e15", "1000000000000000", "1000000000000000"}, {"1e16", "10000000000000000", "10000000000000000"}, {"1e17", "1.0e+17", "1e17"}, {"1e20", "1.0e+20", "1e20"}, {"9007199254740993", "9007199254740993", "9007199254740993"},
	} {
		t.Run(test.input, func(t *testing.T) {
			var value any
			if e := DecodeJSON([]byte(test.input), &value); e != nil {
				t.Fatal(e)
			}
			if got := string(PHPJSON(value)); got != test.php {
				t.Fatal("PHP numeric encoding", got, test.php)
			}
			if got := string(StoredJSON(value)); got != test.stored {
				t.Fatal("MySQL storage encoding", got, test.stored)
			}
		})
	}
	empty, e := encodeValue(map[string]any{})
	if e != nil {
		t.Fatal(e)
	}
	data, e := DecodeFields(string(JSON(map[string]any{"fields": map[string]any{"object": empty}})), nil, true)
	if e != nil {
		t.Fatal(e)
	}
	if _, ok := data["object"].(map[string]any); !ok {
		t.Fatal("an empty object became an array")
	}
}
func TestQueriesParameterizeValuesAndValidateIdentifierCursorAndCollectionGroup(t *testing.T) {
	q := Query{Collection: "products", Filters: []Filter{{Field: "name", Operator: "==", Value: "a' OR 1=1 --"}}}
	sql, args, e := CompileQuery(q, false)
	if e != nil || strings.Contains(sql, "OR 1=1") || len(args) != 2 {
		t.Fatal(sql, args, e)
	}
	q.Filters[0].Field = "x') OR true --"
	if _, _, e = CompileQuery(q, false); e == nil {
		t.Fatal("unsafe field allowed")
	}
	after := "a"
	if _, _, e = CompileQuery(Query{Collection: "products", After: &after}, false); e == nil {
		t.Fatal("cursor without ID order allowed")
	}
	if _, _, e = CompileQuery(Query{Collection: "private", Group: true}, false); e == nil {
		t.Fatal("unsupported group allowed")
	}
}
