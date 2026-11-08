package awinfeed

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os/exec"
	"reflect"
	"strings"
	"testing"
	"time"
)

func fixture() (Feed, Programme, map[string]string) {
	return Feed{ID: "42"}, Programme{ID: 7, Domains: []string{"shop.example", "*.shops.example"}, Currency: "BRL"}, map[string]string{"merchant_id": "7", "data_feed_id": "42", "aw_product_id": "p-1", "product_name": "Celular <b>bom</b>", "merchant_deep_link": "https://SHOP.example:443/a/../product?q=ação", "aw_deep_link": "https://awin1.com/pclick.php?p=p-1&a=123&m=7", "search_price": "123,455", "in_stock": "yes", "brand_name": "Marca", "description": "Uma\n descrição <b>boa</b>", "merchant_category": "Celulares", "model_number": "Model 1"}
}
func TestModelsMatchTypeScript(t *testing.T) {
	feed, p, base := fixture()
	var rows []map[string]any
	addCSV := func(text string, max int) {
		rows = append(rows, map[string]any{"action": "csv", "text": text, "maximumRows": max})
	}
	for _, csv := range []string{"a,b\n1,2", "\ufeffa,b\r\n\"one, two\",\"multi\nline\"\r\n", "a,b\n\"escaped\"\"quote\",2", "a,b\n\"one\"two,2", "a,b\n\"unfinished,2", "a,b\n1\"bad,2", "a,a\n1,2", "a,b\n1", "a,b\n1,2,3", "", "\n\r\n", ",b\n,2", "a,b\n,\n\n", "a,b\n1,2\n3,4"} {
		addCSV(csv, 30000)
		addCSV(csv, 0)
		addCSV(csv, 1)
	}
	addCSV("a\n"+strings.Repeat("x", 100001), 30000)
	addCSV(strings.Repeat("a,", 201)+"z", 30000)
	addCSV("a\n"+strings.Repeat("😀", 50001), 30000)
	addProduct := func(field, value string) {
		copy := map[string]string{}
		for k, v := range base {
			copy[k] = v
		}
		if field != "" {
			copy[field] = value
		}
		rows = append(rows, map[string]any{"action": "product", "row": copy, "feed": feed, "programme": p, "publisher": "123"})
	}
	addProduct("", "")
	for field, values := range map[string][]string{
		"merchant_id": {"8", "07", ""}, "data_feed_id": {"0042", ""}, "aw_product_id": {"bad id", "", "p-1"}, "product_name": {"", " \ufeff ", "<b>", "😀<b>legal</b>\u0085texto"},
		"currency": {"USD", "brl", "", "BRL"}, "search_price": {"1.005", "0.004", "0", "-1", "1e3", "1_0", "100000000", "100000000.0001", "1,2345", "1.12345", " \ufeff20 ", "NaN", "1.00", ""},
		"in_stock":           {"unknown", "0", "false", "no", "out of stock", "sem estoque", "1", "true", "yes", "in stock", "EM ESTOQUE", ""},
		"merchant_deep_link": {"http://shop.example/x", "https://evil.example/", "https://shop.example.evil.example/x", "https://user@shop.example/x", "https://shop.example:444/x", "https://x.shops.example/x", "https://shops.example/x", "https://SHOP.example:443/a/../x?é='"},
		"aw_deep_link":       {"https://awin1.com/pclick.php?p=p-1&a=123&m=7&a=123", "https://awin1.com/pclick.php?p=p-1&a=999&m=7", "https://awin1.com/pclick.php?p=p-1&a=123&m=8", "https://awin1.com/pclick.php?p=p-1&a=123&m=7#ok", "https://www.awin1.com:443/pclick.php?p=p-1&a=123&m=7", "http://awin1.com/pclick.php?p=p-1&a=123&m=7"},
	} {
		for _, v := range values {
			addProduct(field, v)
		}
	}
	now := time.Date(2026, 10, 31, 12, 0, 0, 0, time.UTC)
	for _, delta := range []time.Duration{-49 * time.Hour, -48 * time.Hour, -48*time.Hour - time.Millisecond, 0, time.Hour, time.Hour + time.Millisecond} {
		rows = append(rows, map[string]any{"action": "fresh", "value": now.Add(delta).Format(time.RFC3339Nano), "now": now.UnixMilli()})
	}
	cmd := exec.Command("node", "../../tests/awin-feed-reference.mjs")
	raw, _ := json.Marshal(rows)
	cmd.Stdin = bytes.NewReader(raw)
	out, e := cmd.Output()
	if e != nil {
		if exit, ok := e.(*exec.ExitError); ok {
			t.Fatalf("oracle: %s", exit.Stderr)
		}
		t.Fatal(e)
	}
	var expected []map[string]any
	if e = json.Unmarshal(out, &expected); e != nil {
		t.Fatal(e)
	}
	for i, row := range rows {
		var value any
		var err error
		switch row["action"] {
		case "csv":
			value, err = ParseCSV(row["text"].(string), row["maximumRows"].(int))
		case "product":
			value = FeedProduct(row["row"].(map[string]string), feed, p, "123")
		case "fresh":
			value = Fresh(row["value"].(string), now)
		}
		actual := map[string]any{"value": value}
		if err != nil {
			actual = map[string]any{"error": true}
		}
		encoded, e := json.Marshal(actual)
		if e != nil {
			t.Fatal(e)
		}
		var normalized map[string]any
		_ = json.Unmarshal(encoded, &normalized)
		if !reflect.DeepEqual(normalized, expected[i]) {
			t.Errorf("case %d %v: actual %s expected %v", i, row, encoded, expected[i])
		}
	}
	t.Logf("%d differential catalogue cases", len(rows))
}

func TestAccountAndDestinationBindings(t *testing.T) {
	_, p, _ := fixture()
	destination := "https://shop.example/product"
	good := "https://awin1.com/cread.php?awinmid=7&awinaffid=123&ued=https%3A%2F%2Fshop.example%2Fproduct"
	if _, e := TrackingURL(good, p, "123", destination); e != nil {
		t.Fatal(e)
	}
	for _, bad := range []string{good + "&ued=https%3A%2F%2Fshop.example%2Fproduct", strings.Replace(good, "123", "124", 1), strings.Replace(good, "awinmid=7", "awinmid=8", 1), strings.Replace(good, "shop.example", "evil.example", 1), strings.Replace(good, "cread.php", "pclick.php", 1)} {
		if _, e := TrackingURL(bad, p, "123", destination); e == nil {
			t.Errorf("accepted %s", bad)
		}
	}
	for _, host := range []string{"productdata.awin.com", "datafeed.api.productserve.com"} {
		if _, e := AllowedDownloadURL(fmt.Sprintf("https://%s/datafeed/list", host)); e != nil {
			t.Fatal(e)
		}
	}
	for _, bad := range []string{"http://productdata.awin.com/datafeed/x", "https://evil.example/datafeed/x", "https://productdata.awin.com/x", "https://user@productdata.awin.com/datafeed/x", "https://productdata.awin.com:444/datafeed/x"} {
		if _, e := AllowedDownloadURL(bad); e == nil {
			t.Errorf("accepted %s", bad)
		}
	}
}
