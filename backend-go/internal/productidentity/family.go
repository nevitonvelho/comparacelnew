package productidentity

import (
	"sort"
	"strings"
)

type Family struct{ Brand, Type, Kind, Line, Category string }

func FamilyDescribe(input map[string]any) *Family {
	brand := strings.TrimPrefix(Text(first(input, "brand_name", "brandName", "brand")), "grupo ")
	raw := first(input, "product_name", "name", "raw_title", "title")
	title := Text(raw)
	if brand == "" || contains([]string{"generico", "sem marca", "generic"}, brand) {
		return nil
	}
	category := Text(first(input, "categorySlug", "category"))
	kind := "product"
	if match(`^(capa|pelicula|suporte|refil|controle remoto|peca|carregador)\b`, title) {
		kind = "accessory"
	}
	typ := ""
	switch {
	case match(`\bportatil\b`, title):
		typ = "portatil"
	case match(`\bcassete\b`, title):
		typ = "cassete"
	case match(`\bjanela\b`, title):
		typ = "janela"
	case match(`\b(split|hi wall|high wall|hw)\b`, title):
		typ = "split"
	}
	parts := re(`\s[-–]\s`).Split(raw, -1)
	primary := parts[0]
	air := strings.Contains(category, "ar condicionado") || match(`\bar condicionado\b`, title)
	if air {
		primary = re(`(?i)\b[a-z0-9]+(?:[-/][a-z0-9]+)*\b`).ReplaceAllStringFunc(primary, func(value string) string {
			if match(`(?i)[a-z]`, value) && match(`\d`, value) {
				return " "
			}
			return value
		})
	}
	text := Text(re(`(?i)\b\d+(?:[.,]\d+)?\s*(?:btus?|gb|tb|mb|mah|ghz|mhz|hz|volts?|v|watts?|w|litros?|l|kg|polegadas|pol|inch|cm|mm)\b`).ReplaceAllString(primary, " "))
	stop := strings.Fields("a o os as e de da do das dos em com sem para por novo nova produto modelo marca fabricante original promocao oferta split hi high wall hw ar condicionado condicionador inverter inv smart ai ia wifi wi fi frio fr qf quente so ciclo monofasico trifasico btus btu r32 r 32 branco branca preto preta azul rosa prata vermelho vermelha cinza grafite verde dourado micro ondas microondas memoria ram placa mae processador gabinete fonte nobreak monitor water cooler headset energia protecao componentes computador litros litro gb tb v volts voltagem capacidade refrigeracao celular smartphone telefone tv televisor televisao notebook laptop geladeira refrigerador frost free duplex triplex lavadora maquina lavar roupas liquidificador cafeteira mouse teclado gamer sem fio bluetooth usb hdmi hdr hd full led oled qled camera fone ouvido ventilador portatil cassete janela controle remoto")
	stop = append(stop, strings.Split(brand, " ")...)
	words := []string{}
	for _, word := range strings.Split(text, " ") {
		digits := match(`^\d+$`, word)
		if (len(word) >= 2 || !air && digits) && !contains(stop, word) && (!digits || !air) {
			words = append(words, word)
		}
	}
	words = unique(words)
	alpha := []string{}
	hasModel := false
	for _, word := range words {
		if match(`^[a-z]+$`, word) {
			alpha = append(alpha, word)
		}
		if match(`\d`, word) {
			hasModel = true
		}
	}
	suffix := []string{}
	for _, word := range re(`(?i)\b[a-z0-9]+(?:[-/][a-z0-9]+)*\b`).FindAllString(strings.Join(parts[1:], " "), -1) {
		if match(`(?i)[a-z]`, word) && match(`\d`, word) {
			suffix = append(suffix, Text(word))
		}
	}
	line := append([]string{}, words...)
	if air && len(alpha) > 0 {
		line = alpha
	} else if !air && !hasModel {
		line = append(line, suffix...)
	}
	if len(line) == 0 {
		return nil
	}
	generation := ""
	for _, pattern := range []string{`\b(?:iphone|ipad)\s*(\d+)\b`, `\bgalaxy\s*([asz]\d+)\b`, `\bwatch\s*(?:series\s*)?(\d+)\b`} {
		if m := re(pattern).FindStringSubmatch(title); m != nil {
			generation = m[1]
			break
		}
	}
	sort.Strings(line)
	family := strings.Join(line, " ")
	if generation != "" {
		family += " " + generation
	}
	return &Family{Brand: brand, Type: typ, Kind: kind, Line: family, Category: category}
}
func familyModels(input map[string]any) []string {
	values := []string{}
	switch entries := input["explicit_models"].(type) {
	case []string:
		values = append(values, entries...)
	case []any:
		for _, entry := range entries {
			values = append(values, str(entry))
		}
	}
	specs, _ := input["specs"].([]any)
	for _, entry := range specs {
		if spec, ok := entry.(map[string]any); ok && ModelLabel(first(spec, "name")) {
			values = append(values, first(spec, "value", "display", "value_text"))
		}
	}
	brand := ModelKey(first(input, "brand_name", "brandName", "brand"))
	codes := []string{}
	for _, value := range values {
		value = Text(value)
		if len(strings.Split(value, " ")) > 2 {
			continue
		}
		code := strings.ReplaceAll(value, " ", "")
		if code != brand && len(code) >= 4 && len(code) <= 45 && match(`[a-z]`, code) && match(`\d`, code) && !match(`^(?:ddr|usb|hdmi|wifi|hdr|nr|ipx?|sync|btu)\d`, code) {
			codes = append(codes, code)
		}
	}
	return unique(codes)
}
func familyGeneration(input map[string]any) string {
	title := strings.ToLower(first(input, "name", "product_name", "raw_title", "title"))
	m := re(`\b(?:iphone|ipad|watch(?: series)?)\s*(\d+)\b|\bgalaxy\s*([asz]\d+)\b`).FindStringSubmatch(title)
	if m == nil {
		return ""
	}
	if m[1] != "" {
		return m[1]
	}
	return m[2]
}
func familyCodes(input map[string]any) []string {
	out := []string{}
	for _, value := range re(`(?i)\b[a-z0-9]+(?:[-/][a-z0-9]+)*\b`).FindAllString(first(input, "name", "product_name", "raw_title", "title"), -1) {
		out = append(out, strings.ToLower(re(`(?i)[^a-z0-9]`).ReplaceAllString(value, "")))
	}
	return out
}
func consistentCode(input map[string]any, code string) bool {
	own := familyCodes(input)
	if contains(own, code) {
		return true
	}
	prefix := func(value string) string {
		leading := re(`^[a-z]+`).FindString(value)
		return leading[:min(2, len(leading))]
	}
	for _, other := range own {
		if other != code && len(other) >= 4 && match(`[a-z]`, other) && match(`\d`, other) && prefix(other) == prefix(code) {
			return false
		}
	}
	return true
}
func FamilySame(left, right map[string]any) bool {
	a, b := FamilyDescribe(left), FamilyDescribe(right)
	if a == nil || b == nil || a.Brand != b.Brand || a.Category != "" && b.Category != "" && a.Category != b.Category || a.Type != "" && b.Type != "" && a.Type != b.Type || a.Kind != b.Kind {
		return false
	}
	ga, gb := familyGeneration(left), familyGeneration(right)
	if ga != "" && gb != "" && ga != gb {
		return false
	}
	if a.Line == b.Line {
		return true
	}
	for _, code := range familyModels(left) {
		if consistentCode(left, code) && contains(familyCodes(right), code) {
			return true
		}
	}
	for _, code := range familyModels(right) {
		if consistentCode(right, code) && contains(familyCodes(left), code) {
			return true
		}
	}
	return false
}
func IdentityInput(i Identity) map[string]any {
	return map[string]any{"raw_title": i.RawTitle, "title": i.Title, "brand": i.Brand, "category": i.Category, "explicit_models": i.ExplicitModels}
}
