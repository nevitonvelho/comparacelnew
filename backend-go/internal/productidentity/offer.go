package productidentity

import (
	"encoding/json"
	"math"
	"reflect"
	"strings"
)

// Attributes that make two listings of one family different products with
// different prices. Colour is left out: grouped families list colours per offer.
var variantAttributes = []string{"storage", "ram", "voltage", "size", "capacity", "cooling_btu", "version"}

func variantConflict(expected, actual Identity) bool {
	for _, attribute := range variantAttributes {
		left, right := expected.Attributes[attribute], actual.Attributes[attribute]
		if len(left) > 0 && len(right) > 0 && !reflect.DeepEqual(left, right) {
			return true
		}
	}
	return len(expected.GTINs) > 0 && len(actual.GTINs) > 0 && len(intersect(expected.GTINs, actual.GTINs)) == 0
}

// OfferIdentities accepts an offer of the same brand and line without a full
// comparison only when no variant attribute differs: a 220V fridge, a 512GB
// notebook or a 45mm watch is never priced on the 127V/256GB/41mm product.
func OfferIdentities(expected, actual Identity) (Identity, Identity, bool) {
	titleAttributes := func(i Identity) map[string][]string {
		raw := i.RawTitle
		if raw == "" {
			raw = i.Title
		}
		return Make(map[string]any{"name": raw, "brand": i.Brand, "category": i.Category, "specs": []any{map[string]any{"name": "Capacidade", "value": raw}}}).Attributes
	}
	expected.Attributes = titleAttributes(expected)
	attributes := map[string][]string{}
	for k, v := range actual.Attributes {
		attributes[k] = v
	}
	for k, v := range titleAttributes(actual) {
		attributes[k] = v
	}
	actual.Attributes = attributes
	family := FamilySame(IdentityInput(expected), IdentityInput(actual)) && !actual.Accessory && actual.Condition != "used" && !variantConflict(expected, actual)
	return expected, actual, family
}
func FamilyOffer() map[string]any {
	return map[string]any{"score": 90, "proof": true, "reasons": []string{"Marca e linha coincidem; versões identificadas individualmente nas ofertas"}, "conflicts": []string{}, "unknown": []string{}, "method": "offer_brand_family", "family": true}
}
func ComparisonMap(value Comparison) map[string]any {
	raw, _ := json.Marshal(value)
	out := map[string]any{}
	_ = json.Unmarshal(raw, &out)
	return out
}
func OfferFallback(expected, actual Identity, visual map[string]any, titleThreshold, visualThreshold float64) map[string]any {
	if actual.Brand == "" && expected.Brand != "" && strings.Contains(" "+actual.Title+" ", " "+expected.Brand+" ") {
		actual.Brand = expected.Brand
	}
	comparison := Compare(expected, actual)
	sameBrand := expected.Brand != "" && expected.Brand == actual.Brand
	stop := strings.Fields("a o de da do das dos e com para sem novo nova produto original promocao melhor smart inverter split hi wall ar condicionado tv wi fi wifi hdr10 usb hdmi so btu btus volts branco branca preto preta")
	words := func(title string) []string {
		out := []string{}
		for _, word := range strings.Split(title, " ") {
			if len(word) > 1 && !match(`^\d+(?:gb|tb|mb|mbps|ghz|hz|w|v|kg|l|btu|btus)?$`, word) && !contains(stop, word) {
				out = append(out, word)
			}
		}
		return unique(out)
	}
	left, right := words(expected.Title), words(actual.Title)
	shared := intersect(left, right)
	coverage := float64(len(shared)) / float64(max(1, min(len(left), len(right))))
	overlap := float64(len(shared)) / float64(max(1, len(unique(append(append([]string{}, left...), right...)))))
	leftModels, rightModels := keys(expected.Models), keys(actual.Models)
	sameModel := len(intersect(leftModels, rightModels)) > 0
	if len(leftModels) > 0 && len(rightModels) > 0 && !sameModel {
		comparison.Conflicts = append(comparison.Conflicts, "Códigos/modelos informados no anúncio são diferentes")
	}
	threshold := math.Max(.6, math.Min(.95, titleThreshold))
	titleCompatible := len(shared) >= 3 && coverage >= threshold && overlap >= .4
	proof := len(comparison.Conflicts) == 0 && sameBrand && (sameModel || titleCompatible || comparison.Proof)
	attributes := 0
	for _, field := range []string{"storage", "ram", "color", "voltage", "size", "capacity", "version", "cooling_btu"} {
		if len(expected.Attributes[field]) > 0 && reflect.DeepEqual(expected.Attributes[field], actual.Attributes[field]) {
			attributes++
		}
	}
	similarity := 0.0
	switch value := visual["similarity"].(type) {
	case float64:
		similarity = value
	case json.Number:
		similarity, _ = value.Float64()
	}
	visualProof := !proof && sameBrand && len(comparison.Conflicts) == 0 && visual["method"] == "normalized_pixels_v1" && visual["informative"] == true && similarity >= math.Max(.95, visualThreshold) && attributes >= 2 && len(shared) >= 2 && coverage >= .6 && overlap >= .3
	if visualProof {
		proof = true
		comparison.Reasons = append(comparison.Reasons, "Fotos normalizadas muito semelhantes, fabricante e pelo menos duas características coincidem")
	}
	if visual != nil {
		comparison.Reasons = append(comparison.Reasons, "Comparação visual é evidência auxiliar, não probabilidade de identidade")
	}
	if proof {
		comparison.Score = max(80, min(100, int(round(65+25*coverage+func() float64 {
			if sameModel {
				return 10
			}
			return 0
		}(), 0))))
		if sameModel {
			comparison.Reasons = append(comparison.Reasons, "Oferta: marca e modelo compatíveis com a ficha escolhida")
		} else {
			comparison.Reasons = append(comparison.Reasons, "Oferta: marca e título compatíveis com a ficha escolhida")
		}
		comparison.Reasons = append(comparison.Reasons, "Campos ausentes não foram tratados como divergência")
		comparison.Method = "offer_brand_title"
		if visualProof {
			comparison.Method = "offer_brand_attributes_image"
		} else if sameModel {
			comparison.Method = "offer_brand_model"
		}
	} else if len(comparison.Conflicts) > 0 {
		comparison.Score = 0
	}
	comparison.Proof = proof
	result := ComparisonMap(comparison)
	result["offer_title_coverage"] = round(coverage, 4)
	if visual != nil {
		result["visual"] = visual
	}
	// Legacy wire enum retained for compatibility; implementation is Go.
	result["engine"] = "php_fallback"
	return result
}
