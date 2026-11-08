package adminproducts

import (
	"context"

	"comparacel/backend/internal/documents"
)

func (s *Service) CreateReference(ctx context.Context, value any, actor Actor) (map[string]any, error) {
	m, e := obj(value)
	if e != nil {
		return nil, e
	}
	kind, _ := m["kind"].(string)
	if kind != "brands" && kind != "stores" {
		return nil, fail("Cadastro inválido.")
	}
	name, e := text(m["name"], "Nome", 120, true)
	if e != nil {
		return nil, e
	}
	id, e := text(m["slug"], "Identificador", 140, true)
	if e != nil {
		return nil, e
	}
	if !slug.MatchString(id) {
		return nil, fail("Identificador inválido.")
	}
	website, e := PublicURL(coalesce(m["website"], ""), "Site", true)
	if e != nil {
		return nil, e
	}
	limit := 1
	q := documents.Query{Collection: kind, Filters: []documents.Filter{{Field: "slug", Operator: "==", Value: id}}, Limit: &limit}
	existing, e := s.Documents.Query(ctx, q)
	if e != nil {
		return nil, e
	}
	rows, e := s.Documents.Get(ctx, []string{kind + "/" + id}, nil)
	if e != nil {
		return nil, e
	}
	if len(rows) != 1 {
		return nil, fail("Cadastro inválido.")
	}
	if len(existing.Documents) > 0 || rows[0].Version != nil {
		return nil, &documents.Error{Status: 409, Message: "Este identificador já está cadastrado."}
	}
	now := s.now()
	audit, e := s.id()
	if e != nil {
		return nil, e
	}
	date := now.Format("2006-01-02T15:04:05.000Z")
	if e = s.Documents.Commit(ctx, []documents.Write{{Path: kind + "/" + id, Operation: "create", Data: map[string]any{"name": name, "slug": id, "website": website, "created_at": date, "updated_at": date}}, {Path: "adminAudit/" + audit, Operation: "create", Data: map[string]any{"action": kind + ".create", "name": name, "actorUid": actor.UID, "actorEmail": actor.Email, "createdAt": stamp(now)}}}, []documents.Check{{Path: rows[0].Path, Version: rows[0].Version}, {Query: &q, Version: &existing.Version}}); e != nil {
		return nil, e
	}
	return map[string]any{"id": id, "name": name, "slug": id, "website": website}, nil
}
