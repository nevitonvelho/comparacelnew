package adminproducts

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"time"

	"comparacel/backend/internal/catalogcuration"
	"comparacel/backend/internal/documents"
)

type Store interface {
	Get(context.Context, []string, []string) ([]documents.Document, error)
	Query(context.Context, documents.Query) (documents.Result, error)
	Commit(context.Context, []documents.Write, []documents.Check) error
}
type Actor struct {
	UID   string `json:"uid"`
	Email string `json:"email,omitempty"`
}
type AwinFeed struct {
	AdvertiserID   json.Number `json:"advertiserId"`
	FeedID         string      `json:"feedId"`
	ProductID      string      `json:"productId"`
	DestinationURL string      `json:"destinationUrl"`
	UpdatedAt      string      `json:"updatedAt"`
	SpecEvidence   []any       `json:"specEvidence"`
}
type ImportSource struct {
	Key             string    `json:"key"`
	ExternalID      string    `json:"externalId"`
	StoreID         string    `json:"storeId"`
	OfferID         string    `json:"offerId"`
	MatchDecisionID string    `json:"matchDecisionId,omitempty"`
	PriceCondition  string    `json:"priceCondition,omitempty"`
	Awin            *AwinFeed `json:"awinFeed,omitempty"`
}
type Service struct {
	Documents        Store
	Now              func() time.Time
	NewID            func() (string, error)
	AllowLocalImages bool
}

func newID() (string, error) {
	var b [20]byte
	_, e := rand.Read(b[:])
	return hex.EncodeToString(b[:]), e
}
func (s *Service) id() (string, error) {
	if s.NewID != nil {
		return s.NewID()
	}
	return newID()
}
func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC().Truncate(time.Millisecond)
	}
	return time.Now().UTC().Truncate(time.Millisecond)
}
func stamp(now time.Time) map[string]any {
	return map[string]any{documents.Timestamp: now.Format("2006-01-02T15:04:05.000Z")}
}
func array(v any) []any { a, _ := v.([]any); return a }
func str(v any) string  { s, _ := v.(string); return s }
func coalesce(v, fallback any) any {
	if v == nil {
		return fallback
	}
	return v
}
func truthy(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case bool:
		return x
	case string:
		return x != ""
	case json.Number:
		n := jsNumber(x)
		return n != 0 && !math.IsNaN(n)
	case float64:
		return x != 0 && !math.IsNaN(x)
	}
	return true
}
func oldRevision(data map[string]any) float64 {
	n := jsNumber(data["adminRevision"])
	if math.IsNaN(n) || n == 0 {
		return 0
	}
	return n
}
func copyMap(value any) map[string]any {
	out := map[string]any{}
	if m, ok := value.(map[string]any); ok {
		for k, v := range m {
			out[k] = v
		}
	}
	return out
}
func find(values any, match func(map[string]any) bool) map[string]any {
	for _, v := range array(values) {
		m, ok := v.(map[string]any)
		if ok && match(m) {
			return m
		}
	}
	return nil
}
func specData(spec Spec) map[string]any {
	var numeric, boolValue any
	display := spec.Value
	switch spec.Type {
	case "number":
		display = "—"
		if spec.Value != "" {
			n := jsNumber(spec.Value)
			numeric = num(n)
			display = portugueseNumber(n)
			if spec.Unit != "" {
				display += " " + spec.Unit
			}
		}
	case "bool":
		display = "—"
		if spec.Value != "" {
			boolValue = spec.Value == "true"
			display = "Não"
			if boolValue == true {
				display = "Sim"
			}
		}
	default:
		if display == "" {
			display = "—"
		}
	}
	text := ""
	if spec.Type == "text" {
		text = spec.Value
	}
	return map[string]any{"keySlug": spec.Slug, "name": spec.Name, "group": spec.Group, "type": spec.Type, "unit": spec.Unit, "order": spec.Order, "higherIsBetter": spec.Higher, "value_number": numeric, "value_text": text, "value_bool": boolValue, "display": display}
}
func (s *Service) Save(ctx context.Context, value any, creating bool, actor Actor, source *ImportSource) (map[string]any, error) {
	p, e := Validate(value, s.AllowLocalImages)
	if e != nil {
		return nil, e
	}
	if p.Active && !catalogcuration.Curate(p.Name, p.Category, false).Eligible {
		return nil, fail("Este item está fora do recorte do ComparaCel. Mantenha a ficha como rascunho.")
	}
	if source != nil {
		if _, e = documents.Path("adminImportSources/"+source.Key, false); e != nil {
			return nil, e
		}
		if source.PriceCondition != "" && source.PriceCondition != "pix" && source.PriceCondition != "standard" {
			return nil, fail("Condição de preço inválida.")
		}
	}
	now := s.now()
	auditID, e := s.id()
	if e != nil {
		return nil, e
	}
	for attempt := 0; attempt < 5; attempt++ {
		result, e := s.saveOnce(ctx, p, creating, actor, source, now, auditID)
		var conflict *documents.Error
		if !errors.As(e, &conflict) || conflict.Status != 409 || conflict.Message != "Data changed during transaction." {
			return result, e
		}
	}
	return nil, &documents.Error{Status: 409, Message: "O produto foi alterado em outra aba. Reabra a ficha antes de salvar."}
}
func (s *Service) saveOnce(ctx context.Context, p Product, creating bool, actor Actor, source *ImportSource, now time.Time, auditID string) (map[string]any, error) {
	path := "products/" + p.ID
	paths := []string{path, "brands/" + p.BrandID}
	for _, o := range p.Offers {
		paths = append(paths, "stores/"+o.StoreID)
	}
	if source != nil {
		paths = append(paths, "adminImportSources/"+source.Key)
	}
	rows, e := s.Documents.Get(ctx, paths, nil)
	if e != nil {
		return nil, e
	}
	if len(rows) != len(paths) {
		return nil, errors.New("invalid product reference read")
	}
	old := rows[0].Data
	if source != nil && rows[len(rows)-1].Version != nil && rows[len(rows)-1].Data["productId"] != p.ID {
		return nil, &documents.Error{Status: 409, Message: "Este produto já foi importado em outra ficha. Atualize a lista e tente novamente."}
	}
	if creating && rows[0].Version != nil {
		return nil, &documents.Error{Status: 409, Message: "Já existe um produto com esta URL."}
	}
	if !creating && rows[0].Version == nil {
		return nil, &documents.Error{Status: 404, Message: "Produto não encontrado."}
	}
	if truthy(old["mergedInto"]) {
		return nil, &documents.Error{Status: 409, Message: "Esta ficha foi unida a outra. Edite a ficha de destino."}
	}
	if jsNumber(p.Revision) != oldRevision(old) {
		return nil, &documents.Error{Status: 409, Message: "O produto foi alterado em outra aba. Reabra a ficha antes de salvar."}
	}
	limit := 1
	q := documents.Query{Collection: "categories", Filters: []documents.Filter{{Field: "slug", Operator: "==", Value: p.Category}}, Limit: &limit}
	categories, e := s.Documents.Query(ctx, q)
	if e != nil {
		return nil, e
	}
	if len(categories.Documents) == 0 {
		return nil, fail("Categoria não encontrada.")
	}
	if rows[1].Version == nil {
		return nil, fail("Marca não encontrada.")
	}
	offers := []any{}
	best := math.Inf(1)
	for i, o := range p.Offers {
		store := rows[i+2]
		if store.Version == nil {
			return nil, fail("Uma das lojas não está cadastrada.")
		}
		previous := find(old["offers"], func(v map[string]any) bool {
			return jsString(v["id"]) == o.ID && jsString(coalesce(v["storeId"], v["store"])) == o.StoreID
		})
		data := copyMap(previous)
		available := o.Available && o.Price != nil && jsNumber(o.Price) > 0 && trim(o.URL) != ""
		var cents any
		if o.Price != nil {
			cents = num(math.Floor(jsNumber(o.Price)*100 + 0.5))
		}
		if o.Variant != "" {
			data["variantName"] = o.Variant
		}
		imported := source != nil && source.OfferID == o.ID
		if imported && source.PriceCondition != "" {
			data["priceCondition"] = source.PriceCondition
		}
		if imported || o.Price != nil && (!sameNumber(previous["priceCents"], cents) || previous["url"] != o.URL) {
			data["priceCheckedAt"] = stamp(now)
			// "From" belongs to the price the Shopee sync found, not to one typed or imported.
			delete(data, "priceFrom")
		}
		if available {
			data["unavailableSince"] = nil
			// Hidden by the Shopee sync and turned back on by a person, who has just checked it.
			if _, hidden := data["unavailableBy"]; hidden {
				delete(data, "unavailableBy")
				data["priceCheckedAt"] = stamp(now)
			}
		} else {
			data["unavailableSince"] = coalesce(previous["unavailableSince"], stamp(now))
		}
		if imported {
			data["external_id"] = source.ExternalID
		} else if o.External != nil {
			data["external_id"] = *o.External
		} else if previous["url"] == o.URL {
			data["external_id"] = coalesce(previous["external_id"], "")
		} else {
			data["external_id"] = ""
		}
		data["id"], data["storeId"], data["store"], data["storeName"], data["url"], data["priceCents"], data["price"], data["is_available"], data["currency"] = coalesce(previous["id"], o.ID), o.StoreID, coalesce(store.Data["legacyId"], o.StoreID), str(store.Data["name"]), o.URL, cents, o.Price, available, "BRL"
		if available && cents != nil && jsNumber(cents) < best {
			best = jsNumber(cents)
		}
		offers = append(offers, data)
	}
	// A page needs an offer to be published, not to stay online.
	active := p.Active && (!math.IsInf(best, 1) || old["isActive"] == true)
	specs := []any{}
	for _, spec := range p.Specs {
		data := copyMap(find(old["specs"], func(v map[string]any) bool { return v["group"] == spec.Group && v["keySlug"] == spec.Slug }))
		for k, v := range specData(spec) {
			data[k] = v
		}
		specs = append(specs, data)
	}
	highlights := []any{}
	label := "Ficha técnica"
	labelSet := false
	for _, h := range p.Highlights {
		data := copyMap(find(old["highlights"], func(v map[string]any) bool { return v["kind"] == h.Kind && v["text"] == h.Text }))
		data["kind"], data["text"] = h.Kind, h.Text
		highlights = append(highlights, data)
		if !labelSet && h.Kind == "pro" {
			label = h.Text
			labelSet = true
		}
	}
	var bestValue any
	if !math.IsInf(best, 1) {
		bestValue = num(best)
	}
	var image any
	if p.ImageURL != "" {
		image = p.ImageURL
	}
	date := now.Format("2006-01-02T15:04:05.000Z")
	patch := map[string]any{"name": p.Name, "slug": p.ID, "description": p.Description, "brandId": p.BrandID, "brand": coalesce(rows[1].Data["legacyId"], p.BrandID), "brandName": str(rows[1].Data["name"]), "categorySlug": p.Category, "category": coalesce(categories.Documents[0].Data["legacyId"], categoryID(categories.Documents[0].Path)), "isActive": active, "is_active": active, "imageUrl": image, "overallScore": p.Score, "overall_score": jsString(p.Score), "meta_title": p.MetaTitle, "meta_description": p.MetaDescription, "specs": specs, "offers": offers, "highlights": highlights, "bestPriceCents": bestValue, "label": label, "adminRevision": num(jsNumber(p.Revision) + 1), "updated_at": date, "updatedAt": stamp(now)}
	// The site uses a title only after a person changes it: old generated ones stay out.
	if p.MetaTitle != str(old["meta_title"]) {
		patch["meta_title_active"] = p.MetaTitle != ""
	}
	if creating {
		patch["created_at"] = date
	}
	op := "update"
	if creating {
		op = "create"
	}
	writes := []documents.Write{{Path: path, Operation: op, Data: patch}}
	if source != nil {
		data := map[string]any{"productId": p.ID, "externalId": source.ExternalID, "updatedAt": stamp(now)}
		if source.MatchDecisionID != "" {
			data["matchDecisionId"] = source.MatchDecisionID
		}
		if a := source.Awin; a != nil {
			data["awinAdvertiserId"], data["awinFeedId"], data["awinProductId"], data["awinDestinationUrl"], data["awinFeedUpdatedAt"], data["awinOfferId"], data["awinStoreId"] = a.AdvertiserID, a.FeedID, a.ProductID, a.DestinationURL, a.UpdatedAt, source.OfferID, source.StoreID
			var evidence any = a.SpecEvidence
			if a.SpecEvidence == nil {
				evidence = rows[len(rows)-1].Data["awinSpecEvidence"]
			}
			if truthy(evidence) {
				data["awinSpecEvidence"] = evidence
			}
		}
		writes = append(writes, documents.Write{Path: "adminImportSources/" + source.Key, Operation: "set", Data: data})
	}
	for _, value := range offers {
		o := value.(map[string]any)
		previous := find(old["offers"], func(v map[string]any) bool {
			return jsString(v["id"]) == jsString(o["id"]) && jsString(coalesce(v["storeId"], v["store"])) == jsString(o["storeId"])
		})
		if o["is_available"] == true && o["priceCents"] != nil && !sameNumber(previous["priceCents"], o["priceCents"]) {
			id, e := s.id()
			if e != nil {
				return nil, e
			}
			writes = append(writes, documents.Write{Path: "priceHistory/" + id, Operation: "create", Data: map[string]any{"productSlug": p.ID, "offerId": o["id"], "storeId": o["storeId"], "store": o["store"], "priceCents": o["priceCents"], "price": o["price"], "priceCondition": coalesce(o["priceCondition"], "standard"), "recorded_at": date, "source": "admin"}})
		}
	}
	action := "product.update"
	if creating {
		action = "product.create"
	}
	if source != nil {
		action = "product.import"
	}
	var before any = old["isActive"] == true
	if creating {
		before = nil
	}
	writes = append(writes, documents.Write{Path: "adminAudit/" + auditID, Operation: "create", Data: map[string]any{"action": action, "productId": p.ID, "name": p.Name, "actorUid": actor.UID, "actorEmail": actor.Email, "createdAt": stamp(now), "beforeActive": before, "afterActive": active}})
	checks := []documents.Check{{Query: &q, Version: &categories.Version}}
	for _, row := range rows {
		checks = append(checks, documents.Check{Path: row.Path, Version: row.Version})
	}
	if e = s.Documents.Commit(ctx, writes, checks); e != nil {
		return nil, e
	}
	merged := copyMap(old)
	for k, v := range patch {
		merged[k] = v
	}
	return DTO(p.ID, merged), nil
}
func sameNumber(a, b any) bool {
	_, aNumber := a.(json.Number)
	_, bNumber := b.(json.Number)
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return aNumber && bNumber && jsNumber(a) == jsNumber(b)
}
func categoryID(path string) string {
	for i := len(path) - 1; i >= 0; i-- {
		if path[i] == '/' {
			return path[i+1:]
		}
	}
	return path
}

func (s *Service) Delete(ctx context.Context, id string, revision any, actor Actor) (map[string]any, error) {
	if !slug.MatchString(id) || len(id) > 400 {
		return nil, fail("Produto inválido.")
	}
	n, e := numeric(revision, "Versão", 0, math.MaxFloat64)
	if e != nil || n != math.Trunc(n) {
		return nil, fail("Produto inválido.")
	}
	path := "products/" + id
	rows, e := s.Documents.Get(ctx, []string{path}, nil)
	if e != nil {
		return nil, e
	}
	if len(rows) != 1 || rows[0].Version == nil {
		return nil, &documents.Error{Status: 404, Message: "Produto não encontrado."}
	}
	old := rows[0].Data
	if truthy(old["mergedInto"]) {
		return nil, &documents.Error{Status: 409, Message: "Preserve esta ficha arquivada para manter o redirecionamento e o histórico."}
	}
	if n != oldRevision(old) {
		return nil, &documents.Error{Status: 409, Message: "O produto foi alterado em outra aba. Atualize a lista antes de excluir."}
	}
	limit := 451
	q := documents.Query{Collection: "adminImportSources", Filters: []documents.Filter{{Field: "productId", Operator: "==", Value: id}}, Limit: &limit}
	sources, e := s.Documents.Query(ctx, q)
	if e != nil {
		return nil, e
	}
	if len(sources.Documents) > 450 {
		return nil, fail("Este produto possui muitos vínculos de importação. Não foi excluído.")
	}
	writes := []documents.Write{}
	for _, source := range sources.Documents {
		writes = append(writes, documents.Write{Path: source.Path, Operation: "delete"})
	}
	writes = append(writes, documents.Write{Path: path, Operation: "delete"})
	audit, e := s.id()
	if e != nil {
		return nil, e
	}
	writes = append(writes, documents.Write{Path: "adminAudit/" + audit, Operation: "create", Data: map[string]any{"action": "product.delete", "productId": id, "name": str(old["name"]), "actorUid": actor.UID, "actorEmail": actor.Email, "createdAt": stamp(s.now())}})
	if e = s.Documents.Commit(ctx, writes, []documents.Check{{Path: path, Version: rows[0].Version}, {Query: &q, Version: &sources.Version}}); e != nil {
		return nil, e
	}
	return map[string]any{"id": id, "name": str(old["name"])}, nil
}
