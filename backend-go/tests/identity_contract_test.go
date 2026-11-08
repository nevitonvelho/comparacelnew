//go:build contract

package tests

import (
	"bytes"
	"comparacel/backend/internal/config"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/matching"
	"comparacel/backend/internal/productidentity"
	"context"
	"fmt"
	"os"
	"os/exec"
	"reflect"
	"strings"
	"testing"
)

func TestLaravelGoProductIdentityContracts(t *testing.T) {
	base := map[string]any{"name": "Celular Samsung Galaxy S25 128GB 8GB RAM Preto", "brandName": "Samsung", "categorySlug": "celulares", "specs": []any{map[string]any{"name": "EAN", "value": "4006381333931"}, map[string]any{"name": "MPN", "value": "SM-S931B"}}}
	capture := map[string]any{"name": "Celular Samsung Galaxy S25 128GB 8GB RAM Preto", "brand": "Samsung", "ean": "4006381333931", "mpn": "SM-S931B"}
	type pair struct {
		name             string
		product, capture map[string]any
	}
	cases := []pair{{"same_variant", base, capture}}
	clone := func(input map[string]any) map[string]any {
		out := map[string]any{}
		for k, v := range input {
			out[k] = v
		}
		return out
	}
	for _, variant := range []string{"256GB 8GB RAM Preto", "128GB 12GB RAM Preto", "128GB 8GB RAM Azul", "128GB 8GB RAM", "128GB Preto", "", "Ultra 128GB 8GB RAM Preto"} {
		changed := clone(capture)
		changed["name"] = "Celular Samsung Galaxy S25 " + variant
		cases = append(cases, pair{"variant_" + variant, base, changed})
	}
	for _, name := range []string{"Celular Samsung Galaxy S26 128GB 8GB RAM Preto", "Celular Samsung Galaxy S25 128GB 8GB RAM Preto usado"} {
		changed := clone(capture)
		changed["name"] = name
		cases = append(cases, pair{name, base, changed})
	}
	for _, change := range []struct {
		field string
		value any
	}{{"ean", "04006381333931"}, {"ean", "4006381333932"}, {"mpn", "SM S931B"}, {"brand", "Outra"}, {"ean", "00000000000000"}} {
		changed := clone(capture)
		changed[change.field] = change.value
		cases = append(cases, pair{fmt.Sprint(change), base, changed})
	}
	grouped := clone(base)
	grouped["familyGrouped"] = true
	cases = append(cases, pair{"grouped", grouped, capture})
	ambiguous := clone(base)
	ambiguous["specs"] = []any{map[string]any{"name": "EAN", "value": "4006381333931"}, map[string]any{"name": "GTIN", "value": "7894900011517"}}
	cases = append(cases, pair{"ambiguous_gtin", ambiguous, capture})
	for _, name := range []string{"Cafeteira CM15 Preta 127V", "Cafeteira CM15 Preta 220V", "Cafeteira CM15 Preta"} {
		p := map[string]any{"name": "Cafeteira CM15 Preta 127V", "brandName": "Marca", "categorySlug": "cafeteiras", "specs": []any{map[string]any{"name": "EAN", "value": "4006381333931"}}}
		c := map[string]any{"name": name, "brand": "Marca", "ean": "4006381333931"}
		cases = append(cases, pair{name, p, c})
	}
	for _, title := range []string{"Eletrônico Preto", "Notebook ABC-123 1TB 16 GB DDR5 15,6 polegadas", "Ar Condicionado Split Inverter 12.000 BTUs Branco 220V", "TV Samsung 55 pol QN55Q70D Preto", "Apple Watch Series 10 GPS 46mm Prata", "Cafeteira Três Corações Passione Preta 127V", "Suporte para TV Samsung QN55Q70D", "Roteador Wi-Fi AX3000 USB3 HDR10 R32", "Produto ação 中文 😀"} {
		p := map[string]any{"name": title, "brandName": "Marca"}
		c := map[string]any{"name": strings.ToUpper(title), "brand": "Marca"}
		cases = append(cases, pair{title, p, c})
	}
	pythonExecutions, fallbackExecutions := 0, 0
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			command := exec.Command("php", "reference.php", "identity")
			command.Stdin = bytes.NewReader(documents.JSON(map[string]any{"product": test.product, "capture": test.capture}))
			var stderr bytes.Buffer
			command.Stderr = &stderr
			raw, e := command.Output()
			if e != nil {
				t.Fatal(e, stderr.String())
			}
			var want, got any
			if e = documents.DecodeJSON(raw, &want); e != nil {
				t.Fatal(e, string(raw))
			}
			expected, actual, family := productidentity.OfferIdentities(productidentity.Make(test.product), productidentity.Make(test.capture))
			offer := productidentity.FamilyOffer()
			if !family {
				options := config.DefaultMatching()
				options.PythonScript = os.Getenv("MATCHER_SCRIPT")
				var err error
				offer, err = matching.NewPython(options).Offer(context.Background(), expected, actual, nil)
				if err != nil {
					offer = productidentity.OfferFallback(expected, actual, nil, options.TitleThreshold, options.VisualThreshold)
					fallbackExecutions++
				} else {
					pythonExecutions++
				}
			}
			value := map[string]any{"offer": offer, "expected": productidentity.Make(test.product), "actual": productidentity.Make(test.capture), "comparison": productidentity.Compare(productidentity.Make(test.product), productidentity.Make(test.capture)), "awin": productidentity.Awin(test.product, test.capture, 80)}
			_ = documents.DecodeJSON(documents.JSON(value), &got)
			if !reflect.DeepEqual(want, got) {
				t.Fatalf("identity mismatch\nPHP: %s\nGo: %s", documents.JSON(want), documents.JSON(got))
			}
		})
	}
	if pythonExecutions == 0 || fallbackExecutions == 0 {
		t.Fatal("fixtures must exercise Python and fallback engines")
	}
	t.Logf("Offer engines exercised: Python=%d fallback=%d; remaining cases preserve family rules", pythonExecutions, fallbackExecutions)
}
