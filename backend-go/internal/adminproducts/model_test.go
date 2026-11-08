package adminproducts

import (
	"bytes"
	"encoding/json"
	"os/exec"
	"reflect"
	"testing"

	"comparacel/backend/internal/catalogcuration"
	"comparacel/backend/internal/documents"
)

func sample() map[string]any {
	var m map[string]any
	_ = documents.DecodeJSON([]byte(`{"id":"fixture-phone","revision":0,"name":"Celular fixture","description":"Descrição","brandId":"brand","category":"celulares","imageUrl":"","isActive":true,"overallScore":8.5,"metaTitle":"","metaDescription":"","specs":[{"slug":"ram","name":"RAM","group":"Ficha","type":"number","value":"8","unit":"GB","higherIsBetter":true,"order":0}],"offers":[{"id":"offer-1","storeId":"store","price":100.125,"url":"https://EXAMPLE.test:443/a/../p?q=ação","available":true}],"highlights":[{"kind":"pro","text":"Destaque"}]}`), &m)
	return m
}
func oracle(t *testing.T, rows []map[string]any) []any {
	t.Helper()
	cmd := exec.Command("node", "../../tests/admin-products-reference.mjs")
	cmd.Env = append(cmd.Environ(), "NODE_ENV=production")
	cmd.Stdin = bytes.NewReader(documents.JSON(rows))
	raw, e := cmd.Output()
	if e != nil {
		t.Fatal("TypeScript product oracle", e)
	}
	var out []any
	if e = json.Unmarshal(raw, &out); e != nil {
		t.Fatal(e)
	}
	return out
}
func TestValidationMatchesTypeScript(t *testing.T) {
	var rows []map[string]any
	rows = append(rows, map[string]any{"value": sample()})
	for _, field := range []string{"id", "revision", "name", "description", "brandId", "category", "imageUrl", "isActive", "overallScore", "metaTitle", "metaDescription", "specs", "offers", "highlights"} {
		for _, value := range []any{nil, true, "", json.Number("-1"), json.Number("9007199254740992"), []any{}, map[string]any{}} {
			m := sample()
			m[field] = value
			rows = append(rows, map[string]any{"value": m})
		}
	}
	for _, url := range []string{"https://example.test", "http://EXAMPLE.test:80/a//b/../p", "https://éxample.test/a?q=é 'hi'", "https://user:pass@example.test/", "file:///tmp/x", "javascript:alert(1)", "https://127.1", "https://example.test/%2e%2e/p", " https://example.test/x "} {
		m := sample()
		m["offers"].([]any)[0].(map[string]any)["url"] = url
		rows = append(rows, map[string]any{"value": m})
	}
	for _, value := range []any{json.Number("0"), json.Number("0.01"), json.Number("1.005"), json.Number("100000001"), nil, "1"} {
		m := sample()
		m["offers"].([]any)[0].(map[string]any)["price"] = value
		rows = append(rows, map[string]any{"value": m})
	}
	for _, value := range []string{"0x10", "1.2345", "-1.25", "1e3", "NaN", "Infinity", "true", "-0", "1e20", "1_0", "0x1_0", ".5", "+Infinity", "Inf", "infinity", "0b101", "0o10", " \ufeff8 "} {
		m := sample()
		m["specs"].([]any)[0].(map[string]any)["value"] = value
		rows = append(rows, map[string]any{"value": m})
	}
	expected := oracle(t, rows)
	for i, row := range rows {
		p, e := Validate(row["value"], false)
		actual := map[string]any{}
		if e != nil {
			err, ok := e.(*documents.Error)
			if !ok {
				t.Fatal(e)
			}
			actual["error"], actual["status"] = err.Message, err.Status
		} else {
			actual["value"] = p
		}
		var normalized any
		_ = json.Unmarshal(documents.JSON(actual), &normalized)
		if !reflect.DeepEqual(normalized, expected[i]) {
			t.Fatalf("case %d\ngot %s\nwant %s", i, documents.JSON(normalized), documents.JSON(expected[i]))
		}
	}
	t.Logf("%d product validation cases matched", len(rows))
}
func TestCurationMatchesTypeScript(t *testing.T) {
	var rows []map[string]any
	for _, name := range []string{"Celular Samsung Galaxy S25", "Capa para iPhone", "Óculos VR gaming", "Óculos VRX novo", "Kit de reposição", "Câmera com suporte", "Memória RAM", "Notebook Samsung", "Mouse Pad", "Software", "Produto editorial", "Playstation 5", "Micro-ondas", "Torre de som", "Ar-condicionado", "Kit com 3 fans", "Impressora", "Cartão de memória", "Relógio inteligente", "Apple Watch", "Microsoft Office", "Cadeira gamer", "Estojo para tablet", "Tinta impressora", "Monitor LED", "\ufeffCelular Samsung", "\u0085Celular Samsung"} {
		for _, category := range []string{"celulares", "software-e-servicos", "games-e-acessorios", "informatica-e-acessorios", ""} {
			for _, strict := range []bool{false, true} {
				rows = append(rows, map[string]any{"action": "curation", "name": name, "category": category, "strict": strict})
			}
		}
	}
	expected := oracle(t, rows)
	for i, row := range rows {
		r := catalogcuration.Curate(row["name"].(string), row["category"].(string), row["strict"].(bool))
		var actual any
		_ = json.Unmarshal(documents.JSON(map[string]any{"value": r}), &actual)
		if !reflect.DeepEqual(actual, expected[i]) {
			t.Fatalf("curation case %d differs", i)
		}
	}
	t.Logf("%d curation cases matched", len(rows))
}
