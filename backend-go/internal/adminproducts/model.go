package adminproducts

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/big"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf16"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/jscompat"
	whatwg "github.com/nlnwa/whatwg-url/url"
)

type Product struct {
	ID              string      `json:"id"`
	Revision        json.Number `json:"revision"`
	Name            string      `json:"name"`
	Description     string      `json:"description"`
	BrandID         string      `json:"brandId"`
	Category        string      `json:"category"`
	ImageURL        string      `json:"imageUrl"`
	Active          bool        `json:"isActive"`
	Score           json.Number `json:"overallScore"`
	MetaTitle       string      `json:"metaTitle"`
	MetaDescription string      `json:"metaDescription"`
	Specs           []Spec      `json:"specs"`
	Offers          []Offer     `json:"offers"`
	Highlights      []Highlight `json:"highlights"`
}
type Spec struct {
	Slug   string      `json:"slug"`
	Name   string      `json:"name"`
	Group  string      `json:"group"`
	Type   string      `json:"type"`
	Value  string      `json:"value"`
	Unit   string      `json:"unit"`
	Higher any         `json:"higherIsBetter"`
	Order  json.Number `json:"order"`
}
type Offer struct {
	Variant   string  `json:"variantName"`
	ID        string  `json:"id"`
	StoreID   string  `json:"storeId"`
	Price     any     `json:"price"`
	URL       string  `json:"url"`
	Available bool    `json:"available"`
	External  *string `json:"externalId,omitempty"`
}
type Highlight struct {
	Kind string `json:"kind"`
	Text string `json:"text"`
}

var slug = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
var offerID = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)
var externalID = regexp.MustCompile(`^(?:[A-Z0-9]{10}|(?:item-)?MLB\d+|SHP\d{1,20}-\d{1,20}|MAG[A-Z0-9]{6,20}|AWIN\d{1,15}-[a-f0-9]{24})$`)
var imageURL = regexp.MustCompile(`^https://api\.comparacel\.com\.br/api/v1/media/[a-f0-9]{64}$`)
var localImageURL = regexp.MustCompile(`^http://(?:127\.0\.0\.1|localhost):8000/api/v1/media/[a-f0-9]{64}$`)
var decimalNumber = regexp.MustCompile(`^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$`)
var radixNumber = regexp.MustCompile(`^0(?:[xX][0-9a-fA-F]+|[bB][01]+|[oO][0-7]+)$`)

func fail(message string) error { return &documents.Error{Status: 400, Message: message} }
func trim(text string) string {
	return jscompat.Trim(text)
}
func text(value any, field string, max int, required bool) (string, error) {
	s, ok := value.(string)
	s = trim(s)
	if !ok || len(utf16.Encode([]rune(s))) > max || required && s == "" {
		return "", fail(fmt.Sprintf("%s: valor inválido (máximo %d caracteres).", field, max))
	}
	return s, nil
}
func numeric(value any, field string, min, max float64) (float64, error) {
	n, ok := value.(json.Number)
	var result float64
	var e error
	if ok {
		result, e = n.Float64()
	} else {
		result, ok = value.(float64)
	}
	if !ok || e != nil || math.IsNaN(result) || math.IsInf(result, 0) || result < min || result > max {
		return 0, fail(fmt.Sprintf("%s: informe um número entre %s e %s.", field, strconv.FormatFloat(min, 'f', -1, 64), strconv.FormatFloat(max, 'f', -1, 64)))
	}
	return result, nil
}
func num(n float64) json.Number {
	if n == 0 {
		return json.Number("0")
	}
	raw, _ := json.Marshal(n)
	if !strings.ContainsAny(string(raw), ".eE") {
		if _, e := strconv.ParseInt(string(raw), 10, 64); e != nil {
			return json.Number(strconv.FormatFloat(n, 'e', -1, 64))
		}
	}
	return json.Number(raw)
}
func numberString(n float64) string {
	if math.IsNaN(n) {
		return "NaN"
	}
	if math.IsInf(n, 1) {
		return "Infinity"
	}
	if math.IsInf(n, -1) {
		return "-Infinity"
	}
	if n == 0 {
		return "0"
	}
	raw, _ := json.Marshal(n)
	return string(raw)
}
func boolean(value any, field string) (bool, error) {
	b, ok := value.(bool)
	if !ok {
		return false, fail(field + ": valor inválido.")
	}
	return b, nil
}
func list(value any, field string, max int) ([]any, error) {
	a, ok := value.([]any)
	if !ok || len(a) > max {
		return nil, fail(fmt.Sprintf("%s: limite de %d itens.", field, max))
	}
	return a, nil
}
func obj(value any) (map[string]any, error) {
	m, ok := value.(map[string]any)
	if !ok || m == nil {
		return nil, fail("Dados inválidos.")
	}
	return m, nil
}
func PublicURL(value any, field string, optional bool) (string, error) {
	raw, e := text(value, field, 2000, !optional)
	if e != nil {
		return "", e
	}
	if raw == "" && optional {
		return "", nil
	}
	u, e := whatwg.Parse(raw)
	if e != nil || u.Scheme() != "https" && u.Scheme() != "http" || u.Username() != "" || u.Password() != "" {
		return "", fail(field + ": informe um link http ou https válido.")
	}
	return u.Href(false), nil
}
func jsNumber(value any) float64 {
	switch v := value.(type) {
	case nil:
		return 0
	case bool:
		if v {
			return 1
		}
		return 0
	case json.Number:
		n, _ := v.Float64()
		return n
	case float64:
		return v
	case string:
		s := trim(v)
		if s == "" {
			return 0
		}
		if radixNumber.MatchString(s) {
			base := 16
			if s[1] == 'b' || s[1] == 'B' {
				base = 2
			}
			if s[1] == 'o' || s[1] == 'O' {
				base = 8
			}
			integer, ok := new(big.Int).SetString(s[2:], base)
			if !ok {
				return math.NaN()
			}
			n, _ := integer.Float64()
			return n
		}
		if s == "Infinity" || s == "+Infinity" {
			return math.Inf(1)
		}
		if s == "-Infinity" {
			return math.Inf(-1)
		}
		if !decimalNumber.MatchString(s) {
			return math.NaN()
		}
		n, e := strconv.ParseFloat(s, 64)
		if e == nil || errors.Is(e, strconv.ErrRange) {
			return n
		}
		return math.NaN()
	case []any:
		if len(v) == 0 {
			return 0
		}
		if len(v) == 1 {
			return jsNumber(jsString(v[0]))
		}
	}
	return math.NaN()
}
func jsString(value any) string {
	switch v := value.(type) {
	case nil:
		return "null"
	case string:
		return v
	case bool:
		if v {
			return "true"
		}
		return "false"
	case json.Number:
		return numberString(jsNumber(v))
	case float64:
		return numberString(v)
	case []any:
		out := make([]string, len(v))
		for i, item := range v {
			if item != nil {
				out[i] = jsString(item)
			}
		}
		return strings.Join(out, ",")
	}
	return "[object Object]"
}
func Validate(value any, allowLocalImages bool) (Product, error) {
	var p Product
	m, e := obj(value)
	if e != nil {
		return p, e
	}
	if p.ID, e = text(m["id"], "URL do produto", 400, true); e != nil {
		return p, e
	}
	if !slug.MatchString(p.ID) {
		return p, fail("URL do produto: use letras minúsculas, números e hífens.")
	}
	rev, e := numeric(m["revision"], "Versão", 0, 9007199254740991)
	if e != nil {
		return p, e
	}
	if rev != math.Trunc(rev) {
		return p, fail("Versão inválida.")
	}
	p.Revision = num(rev)
	if p.ImageURL, e = text(m["imageUrl"], "Imagem", 2000, false); e != nil {
		return p, e
	}
	if p.ImageURL != "" && !strings.HasPrefix(p.ImageURL, "https://firebasestorage.googleapis.com/v0/b/comparacel.firebasestorage.app/o/products%2F") && !imageURL.MatchString(p.ImageURL) && !(allowLocalImages && localImageURL.MatchString(p.ImageURL)) {
		return p, fail("Use uma imagem enviada ao Comparacel.")
	}
	values, e := list(m["specs"], "Especificações", 200)
	if e != nil {
		return p, e
	}
	p.Specs = []Spec{}
	seen := map[string]bool{}
	for _, value := range values {
		s, e := obj(value)
		if e != nil {
			return p, e
		}
		var spec Spec
		if spec.Slug, e = text(s["slug"], "Identificador da especificação", 200, true); e != nil {
			return p, e
		}
		if !slug.MatchString(spec.Slug) {
			return p, fail("Identificador da especificação inválido.")
		}
		spec.Type, _ = s["type"].(string)
		if spec.Type != "text" && spec.Type != "number" && spec.Type != "bool" {
			return p, fail("Tipo da especificação inválido.")
		}
		if spec.Value, e = text(s["value"], "Valor da especificação", 2000, false); e != nil {
			return p, e
		}
		if spec.Type == "number" && spec.Value != "" {
			n := jsNumber(spec.Value)
			if math.IsNaN(n) || math.IsInf(n, 0) {
				return p, fail("Valor numérico da especificação inválido.")
			}
		}
		if spec.Type == "bool" && spec.Value != "" && spec.Value != "true" && spec.Value != "false" {
			return p, fail("Valor sim/não inválido.")
		}
		var exists bool
		if spec.Higher, exists = s["higherIsBetter"]; !exists {
			return p, fail("Critério da especificação inválido.")
		}
		if spec.Higher != nil {
			if _, ok := spec.Higher.(bool); !ok {
				return p, fail("Critério da especificação inválido.")
			}
		}
		order, e := numeric(s["order"], "Ordem", 0, 10000)
		if e != nil {
			return p, e
		}
		if order != math.Trunc(order) {
			return p, fail("Ordem inválida.")
		}
		spec.Order = num(order)
		if spec.Name, e = text(s["name"], "Nome da especificação", 200, true); e != nil {
			return p, e
		}
		if spec.Group, e = text(s["group"], "Grupo", 200, true); e != nil {
			return p, e
		}
		if spec.Unit, e = text(s["unit"], "Unidade", 60, false); e != nil {
			return p, e
		}
		key := spec.Group + ":" + spec.Slug
		if seen[key] {
			return p, fail("Há especificações repetidas no mesmo grupo.")
		}
		seen[key] = true
		p.Specs = append(p.Specs, spec)
	}
	values, e = list(m["offers"], "Ofertas", 50)
	if e != nil {
		return p, e
	}
	p.Offers = []Offer{}
	for _, value := range values {
		o, e := obj(value)
		if e != nil {
			return p, e
		}
		var offer Offer
		if offer.StoreID, e = text(o["storeId"], "Loja", 200, true); e != nil {
			return p, e
		}
		if strings.Contains(offer.StoreID, "/") {
			return p, fail("Loja inválida.")
		}
		if external, exists := o["externalId"]; exists {
			id, err := text(external, "Identificador da fonte", 100, false)
			if err != nil {
				return p, err
			}
			offer.External = &id
			if id != "" && !externalID.MatchString(id) {
				return p, fail("Identificador da fonte inválido.")
			}
		}
		variant := o["variantName"]
		if variant == nil {
			variant = ""
		}
		if offer.Variant, e = text(variant, "Versão da oferta", 300, false); e != nil {
			return p, e
		}
		if offer.ID, e = text(o["id"], "Identificador da oferta", 200, true); e != nil {
			return p, e
		}
		if price, exists := o["price"]; !exists || price != nil {
			n, err := numeric(price, "Preço", 0.01, 100000000)
			if err != nil {
				return p, err
			}
			offer.Price = num(math.Floor(n*100+0.5) / 100)
		}
		if offer.URL, e = PublicURL(o["url"], "Link da oferta", false); e != nil {
			return p, e
		}
		if offer.Available, e = boolean(o["available"], "Disponibilidade"); e != nil {
			return p, e
		}
		p.Offers = append(p.Offers, offer)
	}
	ids, links, identities := map[string]bool{}, map[string]bool{}, map[string]bool{}
	for _, offer := range p.Offers {
		if !offerID.MatchString(offer.ID) || ids[offer.ID] {
			return p, fail("Identificador de oferta inválido ou repetido.")
		}
		ids[offer.ID] = true
	}
	for _, offer := range p.Offers {
		key := offer.StoreID + ":" + offer.URL
		if links[key] {
			return p, fail("Este link já está cadastrado nesta loja.")
		}
		links[key] = true
	}
	for _, offer := range p.Offers {
		if offer.External != nil && *offer.External != "" {
			key := offer.StoreID + ":" + *offer.External
			if identities[key] {
				return p, fail("Este anúncio já está cadastrado nesta loja.")
			}
			identities[key] = true
		}
	}
	values, e = list(m["highlights"], "Destaques", 40)
	if e != nil {
		return p, e
	}
	p.Highlights = []Highlight{}
	for _, value := range values {
		h, e := obj(value)
		if e != nil {
			return p, e
		}
		kind, _ := h["kind"].(string)
		if kind != "pro" && kind != "con" {
			return p, fail("Tipo de destaque inválido.")
		}
		s, e := text(h["text"], "Destaque", 2000, true)
		if e != nil {
			return p, e
		}
		p.Highlights = append(p.Highlights, Highlight{kind, s})
	}
	if p.BrandID, e = text(m["brandId"], "Marca", 200, true); e != nil {
		return p, e
	}
	if strings.Contains(p.BrandID, "/") {
		return p, fail("Marca inválida.")
	}
	for _, field := range []struct {
		key, label string
		max        int
		required   bool
		target     *string
	}{{"name", "Nome", 300, true, &p.Name}, {"description", "Descrição", 50000, false, &p.Description}, {"category", "Categoria", 200, true, &p.Category}} {
		if *field.target, e = text(m[field.key], field.label, field.max, field.required); e != nil {
			return p, e
		}
	}
	if p.Active, e = boolean(m["isActive"], "Ativação"); e != nil {
		return p, e
	}
	score, e := numeric(m["overallScore"], "Nota editorial", 0, 10)
	if e != nil {
		return p, e
	}
	p.Score = num(score)
	if p.MetaTitle, e = text(m["metaTitle"], "Título SEO", 70, false); e != nil {
		return p, e
	}
	if p.MetaDescription, e = text(m["metaDescription"], "Descrição SEO", 160, false); e != nil {
		return p, e
	}
	return p, nil
}
