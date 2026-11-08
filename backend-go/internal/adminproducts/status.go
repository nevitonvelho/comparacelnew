package adminproducts

import (
	"context"
	"errors"
	"math"
	"strings"

	"comparacel/backend/internal/catalogcuration"
	"comparacel/backend/internal/documents"
)

func (s *Service) SetActive(ctx context.Context, id string, value any, actor Actor) (map[string]any, error) {
	input, ok := value.(map[string]any)
	if !ok {
		return nil, fail("Confira a situação do produto.")
	}
	active, ok := input["isActive"].(bool)
	rev, e := numeric(input["revision"], "Versão", 0, math.MaxFloat64)
	if !ok || e != nil || rev != math.Trunc(rev) {
		return nil, fail("Confira a situação do produto.")
	}
	if id == "" || strings.Contains(id, "/") || len(id) > 400 {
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
		return nil, &documents.Error{Status: 409, Message: "Esta ficha foi unida a outra. Edite a ficha de destino."}
	}
	if active && !catalogcuration.Curate(jsString(coalesce(old["name"], "")), jsString(coalesce(old["categorySlug"], "")), false).Eligible {
		return nil, fail("Este item está fora do recorte do ComparaCel. Mantenha a ficha como rascunho.")
	}
	if oldRevision(old) != rev {
		return nil, &documents.Error{Status: 409, Message: "O produto foi alterado em outra aba. Atualize a lista antes de tentar novamente."}
	}
	// The original DTO rejects null elements before its transaction commits.
	for _, field := range []string{"specs", "offers", "highlights"} {
		for _, item := range array(old[field]) {
			if item == nil {
				return nil, errors.New("malformed product DTO")
			}
		}
	}
	now := s.now()
	patch := map[string]any{"isActive": active, "is_active": active, "adminRevision": num(rev + 1), "updatedAt": stamp(now), "updated_at": now.Format("2006-01-02T15:04:05.000Z")}
	audit, e := s.id()
	if e != nil {
		return nil, e
	}
	name := str(old["name"])
	if _, ok := old["name"].(string); !ok {
		name = "Produto"
	}
	writes := []documents.Write{{Path: path, Operation: "update", Data: patch}, {Path: "adminAudit/" + audit, Operation: "create", Data: map[string]any{"action": "product.status", "name": name, "productId": id, "actorUid": actor.UID, "actorEmail": actor.Email, "createdAt": stamp(now), "isActive": active}}}
	if e = s.Documents.Commit(ctx, writes, []documents.Check{{Path: path, Version: rows[0].Version}}); e != nil {
		return nil, e
	}
	merged := copyMap(old)
	for k, v := range patch {
		merged[k] = v
	}
	return DTO(id, merged), nil
}
