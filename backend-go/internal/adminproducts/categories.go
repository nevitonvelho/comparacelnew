package adminproducts

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"regexp"
	"strings"
	"unicode/utf16"

	"comparacel/backend/internal/documents"
	"golang.org/x/text/unicode/norm"
)

var categoryReserved = map[string]bool{"admin": true, "api": true, "produto": true, "catalogo": true, "comparar": true, "comunidade": true, "conta": true, "marcas": true, "busca": true, "compare": true, "comparacoes": true, "login": true, "privacidade": true, "termos": true, "minha-conta": true, "marca": true, "perfil": true}
var slugSeparators = regexp.MustCompile(`[^a-z0-9]+`)

func categorySlug(value string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(value) {
		if r < 0x300 || r > 0x36f {
			b.WriteRune(r)
		}
	}
	value = strings.Trim(slugSeparators.ReplaceAllString(strings.ToLower(b.String()), "-"), "-")
	if len(value) > 200 {
		value = value[:200]
	}
	return strings.TrimSuffix(value, "-")
}
func integerRange(value any, maximum float64) bool {
	n, e := numeric(value, "", 0, maximum)
	return e == nil && math.Trunc(n) == n
}

type categoryEntry struct {
	id             string
	visible        bool
	order          any
	representative *string
	seo            map[string]any
}

// SaveCategories ports the existing categories mutation. Its query and product
// checks protect the representative selection against concurrent catalogue edits.
func (s *Service) SaveCategories(ctx context.Context, value any, actor Actor) error {
	m, e := obj(value)
	if e != nil {
		return e
	}
	name, creating := m["name"].(string)
	id := ""
	var entries []categoryEntry
	if creating {
		name = trim(name)
		provided, creatingSlug := m["slug"].(string)
		id = provided
		if !creatingSlug {
			id = categorySlug(name)
		}
		if name == "" || len(utf16.Encode([]rune(name))) > 120 || !slug.MatchString(id) || len(id) > 140 || categoryReserved[id] {
			return fail("Confira o nome e a URL da categoria.")
		}
	} else {
		raw, ok := m["categories"].([]any)
		if !integerRange(m["homeLimit"], 100) || !ok || len(raw) > 100 {
			return fail("Defina uma quantidade entre 0 e 100 categorias.")
		}
		seen := map[string]bool{}
		for _, value := range raw {
			item, ok := value.(map[string]any)
			entry := categoryEntry{}
			var validID, validVisibility bool
			entry.id, validID = item["id"].(string)
			entry.visible, validVisibility = item["showOnHome"].(bool)
			entry.order = item["order"]
			if !ok || !validID || !validVisibility || !integerRange(entry.order, 999) || seen[entry.id] {
				return fail("Confira a ordem e a visibilidade das categorias.")
			}
			seen[entry.id] = true
			if representative, exists := item["representativeProductId"]; exists {
				v, ok := representative.(string)
				if !ok || len(utf16.Encode([]rune(v))) > 400 || v != "" && !slug.MatchString(v) {
					return fail("Confira a ordem e a visibilidade das categorias.")
				}
				entry.representative = &v
			}
			entries = append(entries, entry)
		}
		for i, value := range raw {
			item := value.(map[string]any)
			entries[i].seo = map[string]any{}
			for field, limit := range map[string]int{"seoTitle": 70, "seoDescription": 160} {
				value, exists := item[field]
				if !exists {
					continue
				}
				v, ok := value.(string)
				if v = trim(v); !ok || len(utf16.Encode([]rune(v))) > limit {
					return fail("O título SEO vai até 70 caracteres e a descrição até 160.")
				}
				entries[i].seo[field] = v
			}
		}
	}
	audit, e := s.id()
	if e != nil {
		return e
	}
	now := s.now()
	for attempt := 0; attempt < 5; attempt++ {
		writes := []documents.Write{}
		checks := []documents.Check{}
		action, auditName := "category-created", name
		if creating {
			limit := 1
			q := documents.Query{Collection: "categories", Filters: []documents.Filter{{Field: "slug", Operator: "==", Value: id}}, Limit: &limit}
			existing, e := s.Documents.Query(ctx, q)
			if e != nil {
				return e
			}
			direct, e := s.Documents.Get(ctx, []string{"categories/" + id}, nil)
			if e != nil {
				return e
			}
			if len(existing.Documents) > 0 || direct[0].Version != nil {
				return &documents.Error{Status: 409, Message: "Já existe uma categoria com essa URL."}
			}
			checks = append(checks, documents.Check{Query: &q, Version: &existing.Version}, documents.Check{Path: direct[0].Path, Version: direct[0].Version})
			writes = append(writes, documents.Write{Path: "categories/" + id, Operation: "create", Data: map[string]any{"name": name, "slug": id, "showOnHome": true, "homeOrder": json.Number("100")}})
		} else {
			action, auditName = "categories-home-updated", "Categorias da home"
			q := documents.Query{Collection: "categories"}
			snapshot, e := s.Documents.Query(ctx, q)
			if e != nil {
				return e
			}
			refs := map[string]documents.Document{}
			for _, doc := range snapshot.Documents {
				key := jsString(coalesce(doc.Data["slug"], doc.Path[strings.LastIndexByte(doc.Path, '/')+1:]))
				refs[key] = doc
			}
			checks = append(checks, documents.Check{Query: &q, Version: &snapshot.Version})
			for _, entry := range entries {
				if _, ok := refs[entry.id]; !ok {
					return fail("Categoria não encontrada. Atualize o painel.")
				}
			}
			for _, entry := range entries {
				if entry.representative != nil && *entry.representative != "" {
					product, e := s.Documents.Get(ctx, []string{"products/" + *entry.representative}, nil)
					if e != nil {
						return e
					}
					data := product[0].Data
					if product[0].Version == nil || data["categorySlug"] != entry.id || data["isActive"] != true || !truthy(data["imageUrl"]) {
						return fail("Escolha um produto ativo com imagem da mesma categoria. Atualize o painel se ele foi alterado.")
					}
					checks = append(checks, documents.Check{Path: product[0].Path, Version: product[0].Version})
				}
				patch := map[string]any{"showOnHome": entry.visible, "homeOrder": entry.order}
				if entry.representative != nil {
					patch["representativeProductId"] = *entry.representative
				}
				for field, value := range entry.seo {
					patch[field] = value
				}
				writes = append(writes, documents.Write{Path: refs[entry.id].Path, Operation: "update", Data: patch})
			}
			writes = append(writes, documents.Write{Path: "siteSettings/categories", Operation: "set", Data: map[string]any{"homeLimit": m["homeLimit"]}})
		}
		writes = append(writes, documents.Write{Path: "adminAudit/" + audit, Operation: "create", Data: map[string]any{"action": action, "name": auditName, "actorUid": actor.UID, "actorEmail": actor.Email, "createdAt": stamp(now)}})
		e = s.Documents.Commit(ctx, writes, checks)
		if e == nil {
			return nil
		}
		var conflict *documents.Error
		if !errors.As(e, &conflict) || conflict.Status != 409 || conflict.Message != "Data changed during transaction." {
			return e
		}
	}
	return &documents.Error{Status: 409, Message: "As categorias foram alteradas. Atualize o painel e tente novamente."}
}
