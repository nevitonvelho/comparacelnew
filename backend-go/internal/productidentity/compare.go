package productidentity

import (
	"math"
	"reflect"
	"strings"
)

type Comparison struct {
	Score        int      `json:"score"`
	Proof        bool     `json:"proof"`
	Reasons      []string `json:"reasons"`
	Conflicts    []string `json:"conflicts"`
	Unknown      []string `json:"unknown"`
	TitleOverlap float64  `json:"title_overlap"`
	Method       string   `json:"method"`
}

func intersect(a, b []string) []string {
	out := []string{}
	for _, v := range a {
		if contains(b, v) {
			out = append(out, v)
		}
	}
	return out
}
func keys(values []string) []string {
	out := []string{}
	for _, v := range values {
		out = append(out, strings.ReplaceAll(v, " ", ""))
	}
	return out
}
func titleHasModel(title, model string) bool {
	words := strings.Split(title, " ")
	for start := range words {
		for length := 1; length <= 6; length++ {
			end := min(start+length, len(words))
			if strings.Join(words[start:end], "") == model {
				return true
			}
		}
	}
	return false
}
func round(value float64, places int) float64 {
	scale := math.Pow10(places)
	return math.Floor(value*scale+0.5) / scale
}
func Compare(expected, actual Identity) Comparison {
	if actual.Brand == "" && expected.Brand != "" && strings.Contains(" "+actual.Title+" ", " "+expected.Brand+" ") {
		actual.Brand = expected.Brand
	}
	out := Comparison{Reasons: []string{}, Conflicts: []string{}, Unknown: []string{}}
	if expected.Accessory != actual.Accessory {
		out.Conflicts = append(out.Conflicts, "Acessório não corresponde ao produto principal")
	}
	if actual.Condition == "used" && expected.Condition != "used" {
		out.Conflicts = append(out.Conflicts, "Anúncio usado não corresponde ao produto novo")
	}
	for _, field := range []string{"brand", "category"} {
		left, right := expected.Brand, actual.Brand
		if field == "category" {
			left, right = expected.Category, actual.Category
		}
		if left != "" && right != "" && left != right {
			out.Conflicts = append(out.Conflicts, "Divergência de "+field)
		} else if left != "" && right != "" {
			if field == "brand" {
				out.Score += 15
				out.Reasons = append(out.Reasons, "Fabricante coincide")
			} else {
				out.Score += 5
				out.Reasons = append(out.Reasons, "Categoria coincide")
			}
		} else {
			out.Unknown = append(out.Unknown, field)
		}
	}
	for _, attribute := range []string{"storage", "ram", "color", "voltage", "size", "capacity", "version", "cooling_btu"} {
		left, right := expected.Attributes[attribute], actual.Attributes[attribute]
		if len(left) > 0 && len(right) > 0 && !reflect.DeepEqual(left, right) {
			out.Conflicts = append(out.Conflicts, "Variante divergente: "+attribute)
		} else if len(left) > 0 && len(right) > 0 {
			out.Score += 5
			out.Reasons = append(out.Reasons, "Atributo coincide: "+attribute)
		} else if len(left) > 0 || len(right) > 0 {
			out.Unknown = append(out.Unknown, attribute)
		}
	}
	for _, field := range []string{"gtins", "mpns"} {
		left, right := expected.GTINs, actual.GTINs
		if field == "mpns" {
			left, right = expected.MPNs, actual.MPNs
		}
		if len(left) > 0 && len(right) > 0 && len(intersect(left, right)) == 0 {
			out.Conflicts = append(out.Conflicts, "Identificador divergente: "+field)
		}
	}
	sameGTIN := len(expected.GTINs) == 1 && len(actual.GTINs) == 1 && expected.GTINs[0] == actual.GTINs[0]
	sameMPN := len(intersect(expected.MPNs, actual.MPNs)) > 0 && expected.Brand != "" && expected.Brand == actual.Brand
	explicitLeft, explicitRight := keys(expected.ExplicitModels), keys(actual.ExplicitModels)
	expectedModels, actualModels := keys(expected.Models), keys(actual.Models)
	if len(explicitLeft) > 0 && len(explicitRight) > 0 && len(intersect(explicitLeft, explicitRight)) == 0 {
		out.Conflicts = append(out.Conflicts, "Modelo informado pelo fabricante é diferente")
	}
	shared := intersect(expectedModels, actualModels)
	for _, model := range explicitLeft {
		if len(explicitRight) == 0 && titleHasModel(actual.Title, model) {
			shared = append(shared, model)
		}
	}
	for _, model := range explicitRight {
		if len(explicitLeft) == 0 && titleHasModel(expected.Title, model) {
			shared = append(shared, model)
		}
	}
	sameModel := len(shared) > 0 && expected.Brand != "" && expected.Brand == actual.Brand
	explicitProven := len(explicitLeft) == 0 || len(intersect(explicitLeft, actualModels)) > 0
	for _, model := range explicitLeft {
		if titleHasModel(actual.Title, model) {
			explicitProven = true
		}
	}
	if sameGTIN {
		out.Score += 90
		out.Reasons = append(out.Reasons, "EAN/GTIN válido idêntico")
	} else if sameMPN {
		out.Score += 60
		out.Reasons = append(out.Reasons, "Fabricante e código do fabricante coincidem")
	} else if sameModel {
		out.Score += 60
		out.Reasons = append(out.Reasons, "Fabricante e modelo coincidem: "+strings.Join(unique(shared), ", "))
	} else {
		out.Unknown = append(out.Unknown, "model")
	}
	// PHP explode('',...) retains a single empty word; do not use Fields here.
	leftWords, rightWords := uniqueWords(expected.Title), uniqueWords(actual.Title)
	overlap := float64(len(intersect(leftWords, rightWords))) / float64(max(1, len(uniqueWords(strings.Join(append(append([]string{}, leftWords...), rightWords...), " ")))))
	out.Score += int(round(15*overlap, 0))
	required := []string{}
	if match(`cafeteira|geladeira|refrigerador|freezer|lavadora|lava loucas|microondas|micro ondas|secadora|ar condicionado|fritadeira|forno`, expected.Title) {
		required = []string{"color", "voltage"}
	} else if match(`iphone|galaxy|smartphone|celular|notebook|tablet`, expected.Title) {
		required = []string{"color", "storage"}
	} else if match(`\btv\b|televisor|monitor`, expected.Title) {
		required = []string{"size"}
	}
	if strings.Contains(expected.Title, "notebook") && len(expected.Attributes["ram"]) > 0 {
		required = append(required, "ram")
	}
	critical := []string{}
	if !explicitProven {
		critical = append(critical, "manufacturer_model")
	}
	for _, attribute := range required {
		if len(expected.Attributes[attribute]) == 0 || len(actual.Attributes[attribute]) == 0 {
			critical = append(critical, attribute)
		}
	}
	ambiguous := len(expected.GTINs) > 1 || len(actual.GTINs) > 1 || len(expected.MPNs) > 1 || len(actual.MPNs) > 1
	if ambiguous {
		out.Unknown = append(out.Unknown, "ambiguous_identifiers")
	}
	out.Proof = !ambiguous && (sameGTIN || (sameMPN || sameModel) && len(critical) == 0) && len(out.Conflicts) == 0
	if len(out.Conflicts) > 0 {
		out.Score = 0
	} else {
		out.Score = min(100, out.Score)
	}
	out.Conflicts = unique(out.Conflicts)
	out.Unknown = unique(append(out.Unknown, critical...))
	out.TitleOverlap = round(overlap, 4)
	out.Method = "candidate"
	if sameGTIN {
		out.Method = "gtin"
	} else if sameMPN {
		out.Method = "manufacturer_code"
	} else if sameModel {
		out.Method = "manufacturer_model"
	}
	return out
}
func uniqueWords(value string) []string {
	out := []string{}
	for _, word := range strings.Split(value, " ") {
		if !contains(out, word) {
			out = append(out, word)
		}
	}
	return out
}

type AwinResult struct {
	Exact     bool     `json:"exact"`
	Reasons   []string `json:"reasons"`
	Conflicts []string `json:"conflicts"`
	Unknown   []string `json:"unknown"`
}

func namedModels(title string) []string {
	out := []string{}
	for _, value := range re(`\b(?:iphone\s*\d{1,2}e?|galaxy\s*[asz]\s*\d{1,2}|apple watch\s+(?:series\s*)?\d{1,2})\b`).FindAllString(title, -1) {
		out = append(out, strings.ReplaceAll(value, " ", ""))
	}
	return unique(out)
}
func Awin(product, capture map[string]any, minimum int) AwinResult {
	copied := map[string]any{}
	for k, v := range capture {
		copied[k] = v
	}
	copied["category"] = first(product, "categorySlug")
	expected, actual := Make(product), Make(copied)
	comparison := Compare(expected, actual)
	if (expected.Condition == "used") != (actual.Condition == "used") {
		comparison.Conflicts = append(comparison.Conflicts, "Condições diferentes")
	}
	left, right := namedModels(expected.Title), namedModels(actual.Title)
	if len(left) > 0 && len(right) > 0 && !reflect.DeepEqual(left, right) {
		comparison.Conflicts = append(comparison.Conflicts, "Geração ou linha explicitamente diferente")
	}
	unknown := intersect(comparison.Unknown, []string{"category", "color", "storage", "ram", "voltage", "size", "capacity", "version", "cooling_btu", "manufacturer_model", "ambiguous_identifiers"})
	required := []string{}
	switch first(product, "categorySlug") {
	case "celulares", "notebooks", "tablets":
		required = []string{"color", "storage"}
	case "televisoes", "monitores":
		required = []string{"size"}
	case "cafeteiras", "geladeiras", "maquinas-de-lavar", "micro-ondas", "ar-condicionado":
		required = []string{"color", "voltage"}
	}
	for _, attribute := range required {
		if len(expected.Attributes[attribute]) == 0 || len(actual.Attributes[attribute]) == 0 {
			unknown = append(unknown, attribute)
		}
	}
	if expected.Brand == "" || actual.Brand == "" {
		unknown = append(unknown, "brand")
	}
	if len(expected.Models) > 0 && len(actual.Models) > 0 && len(intersect(keys(expected.Models), keys(actual.Models))) == 0 {
		unknown = append(unknown, "model")
	}
	if value := product["familyGrouped"]; value != nil && value != false && value != "" && value != "0" {
		unknown = append(unknown, "grouped_variants")
	}
	for _, field := range []string{"ean", "gtin", "upc"} {
		if value := first(capture, field); value != "" && value != "0" && GTIN(value) == "" {
			unknown = append(unknown, "invalid_gtin")
		}
	}
	if !comparison.Proof {
		unknown = append(unknown, "identity")
	}
	if comparison.Score < max(1, min(100, minimum)) {
		unknown = append(unknown, "evidence_threshold")
	}
	unknown = unique(unknown)
	return AwinResult{Exact: comparison.Proof && len(comparison.Conflicts) == 0 && len(unknown) == 0, Reasons: comparison.Reasons, Conflicts: comparison.Conflicts, Unknown: unknown}
}
