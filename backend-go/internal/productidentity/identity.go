// Package productidentity preserves the existing conservative PHP identity rules.
// Similarity retrieves candidates; it is never a substitute for variant proof.
package productidentity

import (
	"encoding/json"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

type Identity struct {
	Title          string              `json:"title"`
	RawTitle       string              `json:"raw_title"`
	Brand          string              `json:"brand"`
	Category       string              `json:"category"`
	GTINs          []string            `json:"gtins"`
	MPNs           []string            `json:"mpns"`
	Models         []string            `json:"models"`
	ExplicitModels []string            `json:"explicit_models"`
	Attributes     map[string][]string `json:"attributes"`
	Accessory      bool                `json:"accessory"`
	Condition      string              `json:"condition"`
}

func (i Identity) MarshalJSON() ([]byte, error) {
	type plain Identity
	var attributes any = i.Attributes
	if len(i.Attributes) == 0 {
		attributes = []any{}
	}
	return json.Marshal(struct {
		plain
		Attributes any `json:"attributes"`
	}{plain(i), attributes})
}
func (i *Identity) UnmarshalJSON(raw []byte) error {
	type plain Identity
	var aux struct {
		*plain
		Attributes json.RawMessage `json:"attributes"`
	}
	aux.plain = (*plain)(i)
	if e := json.Unmarshal(raw, &aux); e != nil {
		return e
	}
	i.Attributes = map[string][]string{}
	if len(aux.Attributes) == 0 || string(aux.Attributes) == "[]" || string(aux.Attributes) == "null" {
		return nil
	}
	return json.Unmarshal(aux.Attributes, &i.Attributes)
}

var patterns sync.Map

func re(pattern string) *regexp.Regexp {
	if cached, ok := patterns.Load(pattern); ok {
		return cached.(*regexp.Regexp)
	}
	compiled := regexp.MustCompile(pattern)
	patterns.Store(pattern, compiled)
	return compiled
}
func match(pattern, value string) bool { return re(pattern).MatchString(value) }
func ascii(value string) string {
	value = strings.NewReplacer("ß", "ss", "ẞ", "SS", "æ", "ae", "Æ", "AE", "ø", "o", "Ø", "O", "œ", "oe", "Œ", "OE", "ł", "l", "Ł", "L", "đ", "d", "Đ", "D", "ð", "d", "Ð", "D", "þ", "th", "Þ", "TH").Replace(value)
	return strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		return r
	}, norm.NFKD.String(value))
}
func Text(value string) string {
	return strings.TrimSpace(re(`[^a-z0-9]+`).ReplaceAllString(strings.ToLower(ascii(value)), " "))
}
func Brand(value string) string {
	value = re(`(?i)^(?:grupo\s+|marca\s*:|visite a loja(?: da| do| de)?\s*|brand\s*:)`).ReplaceAllString(value, "")
	value = Text(value)
	if contains([]string{"3coracoes", "trescoracoes", "tres"}, strings.ReplaceAll(value, " ", "")) {
		return "tres coracoes"
	}
	if contains([]string{"", "generico", "generic", "sem marca", "nao informado"}, value) {
		return ""
	}
	return value
}
func ModelKey(value string) string { return strings.ReplaceAll(Text(value), " ", "") }
func ModelLabel(value string) bool {
	return match(`^(?:model|(?:(?:nome|numero|codigo|referencia)(?: do| de)? )?modelo(?: alfanumerico| do fabricante)?)$`, Text(value))
}
func GTIN(value string) string {
	value = re(`[\s.-]`).ReplaceAllString(value, "")
	if !match(`^(?:\d{8}|\d{12,14})$`, value) || match(`^0+$`, value) {
		return ""
	}
	sum := 0
	for i := len(value) - 2; i >= 0; i-- {
		weight := 1
		if (len(value)-2-i)%2 == 0 {
			weight = 3
		}
		sum += int(value[i]-'0') * weight
	}
	if (10-sum%10)%10 != int(value[len(value)-1]-'0') {
		return ""
	}
	return strings.Repeat("0", 14-len(value)) + value
}
func str(value any) string {
	switch v := value.(type) {
	case string:
		return v
	case json.Number:
		return string(v)
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	case int:
		return strconv.Itoa(v)
	case bool:
		if v {
			return "1"
		}
		return ""
	}
	return ""
}
func String(value any) string { return str(value) }
func Truthy(value any) bool {
	switch v := value.(type) {
	case nil:
		return false
	case bool:
		return v
	case string:
		return v != "" && v != "0"
	case json.Number:
		n, e := v.Float64()
		return e == nil && n != 0
	case float64:
		return v != 0
	case int:
		return v != 0
	case []any:
		return len(v) > 0
	case map[string]any:
		return len(v) > 0
	}
	return true
}
func first(data map[string]any, keys ...string) string {
	for _, key := range keys {
		if data[key] != nil {
			return str(data[key])
		}
	}
	return ""
}
func contains(values []string, value string) bool {
	for _, v := range values {
		if v == value {
			return true
		}
	}
	return false
}
func unique(values []string) []string {
	out := []string{}
	for _, value := range values {
		if value != "" && !contains(out, value) {
			out = append(out, value)
		}
	}
	return out
}
func color(value string) string {
	return re(`\b(preta|branca|vermelha|roxa|dourada|black|white|red)\b`).ReplaceAllStringFunc(value, func(v string) string {
		return map[string]string{"preta": "preto", "branca": "branco", "vermelha": "vermelho", "roxa": "roxo", "dourada": "dourado", "black": "preto", "white": "branco", "red": "vermelho"}[v]
	})
}
func voltages(value string, explicit bool) []string {
	if strings.Contains(value, "bivolt") {
		return []string{"bivolt"}
	}
	pattern := `(?i)\b(110|115|120|127|220|230|240)\s*(?:v(?:olts?)?)\b`
	if explicit {
		pattern = `(?i)\b(110|115|120|127|220|230|240)\s*(?:v(?:olts?)?)?\b`
	}
	out := []string{}
	for _, m := range re(pattern).FindAllStringSubmatch(value, -1) {
		out = append(out, m[1])
	}
	return unique(out)
}
func capacities(value string) []string {
	out := []string{}
	for _, m := range re(`(?i)\b(\d+(?:[.,]\d+)?)\s*(gb|tb)\b`).FindAllStringSubmatch(value, -1) {
		number, _ := strconv.ParseFloat(strings.ReplaceAll(m[1], ",", "."), 64)
		if strings.EqualFold(m[2], "tb") {
			number *= 1024
		}
		out = append(out, strconv.FormatFloat(number, 'f', -1, 64)+"gb")
	}
	return out
}
func sizes(value string) []string {
	out := []string{}
	for _, m := range re(`(?i)\b(\d+(?:[.,]\d+)?)\s*(mm|pol\b|polegadas?|["″])`).FindAllStringSubmatch(value, -1) {
		unit := "in"
		if strings.EqualFold(m[2], "mm") {
			unit = "mm"
		}
		out = append(out, strings.ReplaceAll(m[1], ",", ".")+unit)
	}
	return out
}

func Make(input map[string]any) Identity {
	rawTitle := first(input, "name", "title")
	title := Text(rawTitle)
	brand := Brand(first(input, "brandName", "brand"))
	category := Text(first(input, "categorySlug", "category"))
	gtins, mpns, models := []string{}, []string{}, []string{}
	attributes := map[string][]string{}
	add := func(key string, values []string) {
		values = unique(append(append([]string{}, attributes[key]...), values...))
		sort.Strings(values)
		if len(values) > 0 {
			attributes[key] = values
		}
	}
	specs, _ := input["specs"].([]any)
	for _, entry := range specs {
		spec, ok := entry.(map[string]any)
		if !ok {
			continue
		}
		label := Text(first(spec, "name", "keySlug", "slug"))
		raw := ""
		for _, field := range []string{"value", "value_text", "display", "value_number"} {
			if spec[field] != nil && str(spec[field]) != "" {
				raw = str(spec[field])
				break
			}
		}
		value := Text(raw)
		if contains([]string{"", "nao informado", "nao se aplica", "desconhecido"}, value) {
			continue
		}
		if match(`\b(ean|gtin|upc|codigo de barras|barcode)\b`, label) {
			if gtin := GTIN(raw); gtin != "" {
				gtins = append(gtins, gtin)
			}
		}
		if match(`\b(mpn|part number|codigo do fabricante)\b`, label) {
			mpns = append(mpns, strings.ToUpper(re(`(?i)[^a-z0-9]`).ReplaceAllString(raw, "")))
		}
		if ModelLabel(label) && len(value) >= 3 && !contains([]string{"generico", "nao informado"}, value) {
			if gtin := GTIN(raw); gtin != "" {
				gtins = append(gtins, gtin)
			} else {
				models = append(models, value)
			}
		}
		if brand == "" && match(`^(nome da marca|marca|fabricante)$`, label) {
			brand = Brand(raw)
		}
		if match(`\bcor\b|color`, label) {
			add("color", []string{color(value)})
		}
		unit := first(spec, "unit")
		if match(`voltagem|tensao`, label) {
			add("voltage", voltages(value+" "+unit, true))
		}
		if match(`armazenamento|memoria interna|capacidade.*(?:disco|ssd)`, label) {
			add("storage", capacities(raw+" "+unit))
		}
		if match(`memoria ram|^ram$`, label) {
			add("ram", capacities(raw+" "+unit))
		}
		if match(`tamanho.*(?:tela|caixa)|polegadas|diagonal`, label) {
			add("size", sizes(raw+" "+unit))
		}
		if match(`capacidade|volume`, label) {
			values := []string{}
			for _, m := range re(`(?i)\b(\d+(?:[.,]\d+)?)\s*(litros?|l|kg)\b`).FindAllStringSubmatch(raw+" "+unit, -1) {
				suffix := "kg"
				if strings.HasPrefix(strings.ToLower(m[2]), "l") {
					suffix = "l"
				}
				values = append(values, strings.ReplaceAll(m[1], ",", ".")+suffix)
			}
			add("capacity", values)
		}
	}
	for _, field := range []string{"gtin", "ean", "upc"} {
		if gtin := GTIN(first(input, field)); gtin != "" {
			gtins = append(gtins, gtin)
		}
	}
	if mpn := first(input, "mpn"); mpn != "" && mpn != "0" {
		mpns = append(mpns, strings.ToUpper(re(`(?i)[^a-z0-9]`).ReplaceAllString(mpn, "")))
	}
	if model := first(input, "model"); model != "" && model != "0" {
		models = append(models, Text(model))
	}
	if len(attributes["color"]) == 0 {
		values := []string{}
		for _, m := range re(`\b(preto|preta|branco|branca|azul|verde|rosa|prata|dourado|dourada|grafite|roxo|roxa|vermelho|vermelha)\b`).FindAllString(title, -1) {
			values = append(values, color(m))
		}
		add("color", values)
	}
	if len(attributes["voltage"]) == 0 {
		add("voltage", voltages(title, false))
	}
	if len(attributes["storage"]) == 0 {
		values := capacities(title)
		if match(`celular|smartphone|iphone|galaxy|notebook|tablet`, title+" "+category) && len(values) > 0 {
			sort.SliceStable(values, func(i, j int) bool {
				a, _ := strconv.ParseFloat(strings.TrimSuffix(values[i], "gb"), 64)
				b, _ := strconv.ParseFloat(strings.TrimSuffix(values[j], "gb"), 64)
				return a > b
			})
			values = values[:1]
		}
		add("storage", values)
	}
	if len(attributes["ram"]) == 0 {
		values := []string{}
		for _, m := range re(`(?i)\b(\d+)\s*gb\s*(?:de\s*)?(?:ram|ddr[345])\b`).FindAllStringSubmatch(title, -1) {
			values = append(values, m[1]+"gb")
		}
		add("ram", values)
	}
	if len(attributes["size"]) == 0 {
		add("size", sizes(rawTitle))
	}
	rawLower := strings.ToLower(ascii(rawTitle))
	if btu := re(`(?i)\b(\d{1,3}[.,]\d{3}|\d{4,5})\s*(?:btu|btus)\b`).FindStringSubmatch(rawLower); btu != nil {
		add("cooling_btu", []string{re(`\D`).ReplaceAllString(btu[1], "")})
	} else if btu := re(`\b(\d{1,2})k\b`).FindStringSubmatch(rawLower); btu != nil && match(`ar[ -]cond|split`, rawLower) {
		n, _ := strconv.Atoi(btu[1])
		add("cooling_btu", []string{strconv.Itoa(n * 1000)})
	}
	versions := re(`\b(?:ultra|pro|max|plus|mini|lite|fe|cellular|gps)\b`).FindAllString(title, -1)
	if len(versions) > 0 || match(`\b(?:iphone\s*\d+|galaxy\s*[asz]\d+)\b`, title) {
		if len(versions) == 0 {
			versions = []string{"standard"}
		}
		add("version", versions)
	}
	titleModels := []string{}
	for _, token := range re(`(?i)\b[a-z0-9]+(?:[./-][a-z0-9]+)*\b`).FindAllString(rawTitle, -1) {
		token = Text(token)
		if len(token) >= 3 && match(`[a-z]`, token) && match(`\d`, token) && !match(`^(?:\d+(?:gb|tb|mb|mbps|gbps|ghz|mhz|hz|w|v|mah|kg|l|mm|cm|g|k|btu|btus)|hdr\d+|hdmi\d*|usb\d*|wifi\d*|r32|r410a|r290|ac\d{3,5}|ax\d{3,5}|be\d{3,5}|b0[a-z0-9]{8}|3coracoes)$`, strings.ReplaceAll(token, " ", "")) {
			titleModels = append(titleModels, token)
		}
	}
	ignored := strings.Fields("btu btus voice free wifi wi usb hdmi hdr de com ate tv hd full smart ai frio vento sem cor preta preto branca branco da do dos das em as max pro plus mini ultra")
	// "Midea 12.000 BTUs", "Dell 15" and "Ryzen 7" are a brand, a size and a processor, never the model "midea12".
	notModel := append(strings.Split(brand, " "), "core", "ryzen", "intel", "amd", "rtx", "gtx", "rx", "tela", "ssd", "ram")
	withoutPower := re(`\b\d{1,3}(?: \d{3}|\d{2,3})? (?:btus?|btu h)\b`).ReplaceAllString(title, " | ")
	for _, model := range re(`(?i)\b([a-z]{1,5})[\s-]+(\d{1,5}[a-z]{0,3})\b`).FindAllStringSubmatch(withoutPower, -1) {
		if contains(notModel, model[1]) && match(`^\d+$`, model[2]) {
			continue
		}
		if !match(`^\d+(?:gb|tb|mb|mbps|ghz|mhz|hz|w|v|kg|l|mm|cm|g|k)$`, model[2]) && !contains(ignored, model[1]) && !match(`^(?:r32|r410a|r290|ac\d{3,5}|ax\d{3,5}|be\d{3,5})$`, model[1]+model[2]) {
			titleModels = append(titleModels, model[1]+model[2])
		}
	}
	condition := "unknown"
	if match(`\b(usado|usada|used|seminovo|seminova|recondicionado|recondicionada|reembalado|reembalada|mostruario|vitrine|renewed|refurbished|open box)\b`, title+" "+first(input, "item_condition")) {
		condition = "used"
	} else if input["item_condition"] == "new" {
		condition = "new"
	}
	return Identity{Title: title, RawTitle: rawTitle, Brand: brand, Category: category, GTINs: unique(gtins), MPNs: unique(mpns), Models: unique(append(append([]string{}, models...), titleModels...)), ExplicitModels: unique(models), Attributes: attributes, Accessory: match(`^(?:suporte|capa|pelicula|carregador|cabo|controle remoto|peca|refil|reposicao|capsulas|jarra para|bolsa|case)\b`, title) || match(`\b(?:capas?|capinhas?|peliculas?|vidro temperado|protetor de tela|(?:carregador|fonte|cabo|case) para)\b`, title), Condition: condition}
}
