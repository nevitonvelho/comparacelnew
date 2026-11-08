package matching

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"time"

	"comparacel/backend/internal/catalogprojection"
	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/productidentity"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

var productSlug = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

func (s *Service) Approve(ctx context.Context, id, productID, actor string) error {
	if len(id) != 64 || len(productID) > 400 || !productSlug.MatchString(productID) || actor == "" {
		return &documents.Error{Status: 422, Message: "Invalid review confirmation"}
	}
	q := dbgen.New(s.Documents.Pool)
	review, e := q.FindPendingMatchingReview(ctx, id)
	if errors.Is(e, pgx.ErrNoRows) {
		return &documents.Error{Status: 404, Message: ""}
	}
	if e != nil {
		return e
	}
	var capture, decision map[string]any
	if e = documents.DecodeJSON(review.Capture, &capture); e != nil {
		return e
	}
	if e = documents.DecodeJSON(review.Decision, &decision); e != nil {
		return e
	}
	allowed := false
	candidates, _ := decision["candidates"].([]any)
	for _, value := range candidates {
		candidate, _ := value.(map[string]any)
		if candidate["product_id"] == productID {
			allowed = true
		}
	}
	if !allowed {
		return &documents.Error{Status: 422, Message: ""}
	}
	productPath := "products/" + productID
	docs, e := s.Documents.Get(ctx, []string{productPath}, nil)
	if e != nil {
		return e
	}
	products, e := catalogprojection.Products(ctx, q, []string{productID})
	if e != nil {
		return e
	}
	product, ok := products[productID]
	if !ok {
		return &documents.Error{Status: 404, Message: ""}
	}
	comparison := productidentity.Compare(product.Identity, productidentity.Make(capture))
	if len(comparison.Conflicts) > 0 {
		return &documents.Error{Status: 422, Message: "Corrija as divergências antes de vincular: " + strings.Join(comparison.Conflicts, " · ")}
	}
	source, external := productidentity.String(capture["source"]), productidentity.String(capture["external_id"])
	path := "adminImportSources/" + source + "-" + catalogprojection.External(source, external)
	old, e := s.Documents.Get(ctx, []string{path}, nil)
	if e != nil {
		return e
	}
	if old[0].Data != nil && old[0].Data["productId"] != productID {
		return &documents.Error{Status: 409, Message: ""}
	}
	at := s.Documents.Now().UTC()
	timestamp := at.Format("2006-01-02T15:04:05.000000Z")
	decision["manual_review"] = map[string]any{"product_id": productID, "actor": actor, "at": timestamp, "reason": "Fabricante, modelo e variantes conferidos pelo responsável"}
	return s.Documents.CommitRelated(ctx, []documents.Write{{Path: path, Operation: "set", Data: map[string]any{"productId": productID, "externalId": external, "reviewDecisionId": review.DecisionID.String(), "reviewedBy": actor, "updatedAt": map[string]any{"__comparacel_timestamp": timestamp}}}}, []documents.Check{{Path: path, Version: old[0].Version}, {Path: productPath, Version: docs[0].Version}}, func(tx pgx.Tx) error {
		count, e := dbgen.New(tx).ApproveMatchingReview(ctx, dbgen.ApproveMatchingReviewParams{ListingHash: id, DecisionID: review.DecisionID, Decision: documents.PHPJSON(decision), UpdatedAt: pgtype.Timestamptz{Time: at.Truncate(time.Second), Valid: true}})
		if e != nil {
			return e
		}
		if count != 1 {
			return &documents.Error{Status: 409, Message: "Review changed during confirmation"}
		}
		return nil
	})
}
