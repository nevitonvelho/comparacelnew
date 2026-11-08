package matching

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"sort"
	"time"

	"comparacel/backend/internal/catalogprojection"
	"comparacel/backend/internal/config"
	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/productidentity"
	"github.com/jackc/pgx/v5/pgtype"
)

type Service struct {
	Documents *documents.Store
	Options   config.CatalogMatching
	Python    *Python
	UUID      func() (string, error)
}

func New(store *documents.Store, options *config.CatalogMatching) *Service {
	settings := config.DefaultMatching()
	if options != nil {
		settings = *options
	}
	return &Service{Documents: store, Options: settings, Python: NewPython(settings), UUID: uuid}
}
func uuid() (string, error) {
	var b [16]byte
	if _, e := rand.Read(b[:]); e != nil {
		return "", e
	}
	b[6] = (b[6] & 15) | 64
	b[8] = (b[8] & 63) | 128
	raw := hex.EncodeToString(b[:])
	return raw[:8] + "-" + raw[8:12] + "-" + raw[12:16] + "-" + raw[16:20] + "-" + raw[20:], nil
}
func Number(value any) int {
	switch v := value.(type) {
	case int:
		return v
	case int32:
		return int(v)
	case int64:
		return int(v)
	case float64:
		return int(v)
	case json.Number:
		f, _ := v.Float64()
		return int(f)
	}
	return 0
}
func stringsOf(value any) []string {
	out := []string{}
	switch v := value.(type) {
	case []string:
		return append(out, v...)
	case []any:
		for _, entry := range v {
			if text, ok := entry.(string); ok {
				out = append(out, text)
			}
		}
	}
	return out
}
func proof(result map[string]any) bool { value, _ := result["proof"].(bool); return value }
func (s *Service) offer(ctx context.Context, expected, actual productidentity.Identity, visual map[string]any) map[string]any {
	expected, actual, family := productidentity.OfferIdentities(expected, actual)
	if family {
		return productidentity.FamilyOffer()
	}
	result, e := s.Python.Offer(ctx, expected, actual, visual)
	if e == nil {
		return result
	}
	return productidentity.OfferFallback(expected, actual, visual, s.Options.TitleThreshold, s.Options.VisualThreshold)
}
func (s *Service) Decide(ctx context.Context, capture map[string]any, target, purpose string) (map[string]any, error) {
	captureCopy := map[string]any{}
	for k, v := range capture {
		captureCopy[k] = v
	}
	capture = captureCopy
	source := productidentity.String(capture["source"])
	external := catalogprojection.External(source, productidentity.String(capture["external_id"]))
	capture["external_id"] = external
	identity := productidentity.Make(capture)
	q := dbgen.New(s.Documents.Pool)
	ids, e := q.LookupMatchingProducts(ctx, catalogprojection.LookupHash("external", source+"|"+external))
	if e != nil {
		return nil, e
	}
	mapping, e := s.Documents.Get(ctx, []string{"adminImportSources/" + source + "-" + external}, nil)
	if e != nil {
		return nil, e
	}
	if id, ok := mapping[0].Data["productId"].(string); ok {
		ids = append(ids, id)
	}
	ids = unique(ids)
	exactListing := len(ids) > 0
	products := map[string]catalogprojection.Product{}
	loaded := map[string]bool{}
	load := func(ids []string) error {
		missing := []string{}
		for _, id := range unique(ids) {
			if !loaded[id] {
				loaded[id] = true
				missing = append(missing, id)
			}
		}
		if len(missing) == 0 {
			return nil
		}
		found, e := catalogprojection.Products(ctx, q, missing)
		if e != nil {
			return e
		}
		for id, p := range found {
			products[id] = p
		}
		return nil
	}
	if (purpose == "offer" || purpose == "audit") && target != "" {
		if e = load([]string{target}); e != nil {
			return nil, e
		}
		product, exists := products[target]
		comparison := map[string]any{"score": 0, "proof": false, "reasons": []string{}, "conflicts": []string{"Ficha de destino não encontrada"}, "unknown": []string{}, "method": "none"}
		if exists {
			visual, _ := capture["visual"].(map[string]any)
			comparison = s.offer(ctx, product.Identity, identity, visual)
		}
		for _, owner := range ids {
			if owner != target {
				comparison["conflicts"] = append(stringsOf(comparison["conflicts"]), "Anúncio já vinculado a outra ficha")
				comparison["proof"] = false
				comparison["score"] = 0
				break
			}
		}
		if purpose == "offer" && len(ids) == 1 && ids[0] == target && len(stringsOf(comparison["conflicts"])) == 0 {
			comparison["proof"] = true
			comparison["score"] = 100
			comparison["method"] = "external_id"
			comparison["reasons"] = append([]string{"Identificador externo e loja já vinculados à ficha"}, stringsOf(comparison["reasons"])...)
		}
		matched := proof(comparison) && Number(comparison["score"]) >= max(1, min(100, s.Options.Safe))
		status := "pending"
		var productID any
		if matched {
			status = "matched"
			productID = target
		}
		candidate := map[string]any{"product_id": target, "name": productidentity.String(product.Data["name"]), "opensearch_score": nil}
		for k, v := range comparison {
			candidate[k] = v
		}
		decision := map[string]any{"status": status, "product_id": productID, "creation_id": nil, "purpose": purpose, "target_product_id": target, "score": comparison["score"], "score_type": "evidence_points", "reasons": comparison["reasons"], "conflicts": unique(stringsOf(comparison["conflicts"])), "unknown": comparison["unknown"], "method": comparison["method"], "candidates": []any{candidate}, "search": map[string]any{"configured": s.Options.SearchEnabled, "available": true, "used": false}, "thresholds": map[string]any{"safe": s.Options.Safe, "offer_title": s.Options.TitleThreshold}}
		return s.record(ctx, capture, decision)
	}
	gtinCandidates := false
	retrieved := retrieval{Configured: s.Options.SearchEnabled && s.Options.SearchURL != "", Available: true, Scores: map[string]any{}}
	if !exactListing {
		for _, gtin := range identity.GTINs {
			found, e := q.LookupMatchingProducts(ctx, catalogprojection.LookupHash("gtin", gtin))
			if e != nil {
				return nil, e
			}
			gtinCandidates = gtinCandidates || len(found) > 0
			ids = append(ids, found...)
		}
		for _, model := range append(append([]string{}, identity.MPNs...), identity.Models...) {
			if identity.Brand != "" {
				found, e := q.LookupMatchingProducts(ctx, catalogprojection.LookupHash("model", identity.Brand+"|"+productidentity.ModelKey(model)))
				if e != nil {
					return nil, e
				}
				ids = append(ids, found...)
			}
		}
		if e = load(ids); e != nil {
			return nil, e
		}
		safeCount := 0
		for _, id := range unique(ids) {
			if product, exists := products[id]; exists {
				comparison := productidentity.Compare(product.Identity, identity)
				if comparison.Proof && comparison.Score >= max(1, min(100, s.Options.Safe)) {
					safeCount++
				}
			}
		}
		if len(ids) == 0 || safeCount != 1 {
			retrieved, e = search(ctx, q, s.Options, capture, identity)
			if e != nil {
				return nil, e
			}
			ids = append(ids, retrieved.IDs...)
		}
	}
	if target != "" && !exactListing {
		ids = append(ids, target)
	}
	if e = load(ids); e != nil {
		return nil, e
	}
	candidates := []map[string]any{}
	for _, id := range unique(ids) {
		product, exists := products[id]
		if !exists {
			continue
		}
		comparison := productidentity.Compare(product.Identity, identity)
		if exactListing && len(comparison.Conflicts) == 0 {
			comparison.Score = 100
			comparison.Proof = true
			comparison.Method = "external_id"
			comparison.Reasons = append([]string{"Identificador externo e origem já vinculados"}, comparison.Reasons...)
		}
		candidate := productidentity.ComparisonMap(comparison)
		candidate["product_id"] = id
		candidate["name"] = productidentity.String(product.Data["name"])
		candidate["opensearch_score"] = retrieved.Scores[id]
		candidates = append(candidates, candidate)
	}
	sort.SliceStable(candidates, func(i, j int) bool {
		left, right := Number(candidates[i]["score"]), Number(candidates[j]["score"])
		if left != right {
			return left > right
		}
		return candidates[i]["product_id"].(string) < candidates[j]["product_id"].(string)
	})
	safe := max(1, min(100, s.Options.Safe))
	review := max(0, min(safe, s.Options.Review))
	margin := max(0, s.Options.Margin)
	best := map[string]any{"score": 0, "proof": false, "reasons": []string{}, "conflicts": []string{}, "unknown": []string{}, "method": "none"}
	if len(candidates) > 0 {
		best = candidates[0]
	}
	ambiguous := false
	if len(candidates) > 1 {
		second := candidates[1]
		ambiguous = len(stringsOf(second["conflicts"])) == 0 && (Number(best["score"]) == Number(second["score"]) || margin > Number(best["score"])-Number(second["score"]))
	}
	status := "new"
	if len(candidates) > 0 && proof(best) && Number(best["score"]) >= safe && !ambiguous {
		status = "matched"
	}
	reasons := stringsOf(best["reasons"])
	overlap := 0.0
	switch value := best["title_overlap"].(type) {
	case float64:
		overlap = value
	case json.Number:
		overlap, _ = value.Float64()
	}
	if status != "matched" && (exactListing || gtinCandidates || len(candidates) > 0 && (Number(best["score"]) >= review || overlap >= .8) || !retrieved.Available) {
		status = "pending"
	}
	if ambiguous {
		reasons = append(reasons, "Candidatos ambíguos: diferença de pontuação menor que o limiar")
	}
	if !retrieved.Available {
		reasons = append(reasons, "OpenSearch indisponível; criação automática suspensa para evitar duplicação")
	}
	if target != "" && (status != "matched" || best["product_id"] != target) {
		status = "pending"
		reasons = append(reasons, "A oferta não foi confirmada para o produto solicitado")
	}
	var productID, creationID any
	if status == "matched" {
		productID = best["product_id"]
	}
	if status == "new" {
		creationID = creation(identity, source, external)
	}
	if len(candidates) > 10 {
		candidates = candidates[:10]
	}
	decision := map[string]any{"status": status, "product_id": productID, "creation_id": creationID, "score": best["score"], "score_type": "evidence_points", "reasons": unique(reasons), "conflicts": best["conflicts"], "unknown": best["unknown"], "method": best["method"], "candidates": candidates, "search": map[string]any{"configured": retrieved.Configured, "available": retrieved.Available, "used": retrieved.Used}, "thresholds": map[string]any{"safe": safe, "review": review, "minimum_margin": margin}}
	return s.record(ctx, capture, decision)
}
func creation(identity productidentity.Identity, source, external string) string {
	key := source + "|" + external
	if len(identity.GTINs) == 1 {
		key = "gtin|" + identity.GTINs[0]
	} else if identity.Brand != "" && (len(identity.MPNs) > 0 || len(identity.Models) > 0) {
		models := identity.MPNs
		if len(models) == 0 {
			models = identity.ExplicitModels
		}
		if len(models) == 0 {
			models = identity.Models
		}
		normalized := []string{}
		for _, model := range models {
			normalized = append(normalized, productidentity.ModelKey(model))
		}
		sort.Strings(normalized)
		var attrs any = identity.Attributes
		if len(identity.Attributes) == 0 {
			attrs = []any{}
		}
		key = string(documents.JSON([]any{identity.Brand, identity.Category, normalized, attrs}))
	}
	return "catalog-" + documents.Hash(key)[:32]
}
func (s *Service) record(ctx context.Context, capture, decision map[string]any) (map[string]any, error) {
	id, e := s.UUID()
	if e != nil {
		return nil, e
	}
	var uuid pgtype.UUID
	if e = uuid.Scan(id); e != nil {
		return nil, e
	}
	decision["decision_id"] = id
	tx, e := s.Documents.Pool.Begin(ctx)
	if e != nil {
		return nil, e
	}
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)
	source := productidentity.String(capture["source"])
	external := productidentity.String(capture["external_id"])
	listing := documents.Hash(source + "\x00" + external)
	status := decision["status"].(string)
	productID, hasID := decision["product_id"].(string)
	now := pgtype.Timestamptz{Time: s.Documents.Now().UTC().Truncate(time.Second), Valid: true}
	details := documents.PHPJSON(decision)
	if e = q.RecordMatchingDecision(ctx, dbgen.RecordMatchingDecisionParams{ID: uuid, ListingHash: listing, Source: source, ExternalID: external, Status: status, ProductID: pgtype.Text{String: productID, Valid: hasID}, Score: int32(Number(decision["score"])), Details: details, CreatedAt: now}); e != nil {
		return nil, e
	}
	if status == "pending" {
		e = q.UpsertMatchingReview(ctx, dbgen.UpsertMatchingReviewParams{ListingHash: listing, DecisionID: uuid, Capture: documents.JSON(capture), Decision: details, CreatedAt: now})
	} else {
		e = q.ResolveMatchingReview(ctx, dbgen.ResolveMatchingReviewParams{ListingHash: listing, DecisionID: uuid, Decision: details, UpdatedAt: now})
	}
	if e != nil {
		return nil, e
	}
	return decision, tx.Commit(ctx)
}
