// Package awinsync refreshes only offers already mapped to an approved Awin
// feed. It does not discover products, match variants, or generate affiliate links.
package awinsync

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"comparacel/backend/internal/adminproducts"
	"comparacel/backend/internal/awinfeed"
	"comparacel/backend/internal/documents"
)

type Reader interface {
	Configured() bool
	Programmes(context.Context) ([]awinfeed.Programme, error)
	Feeds(context.Context, []awinfeed.Programme) ([]awinfeed.Feed, error)
	Products(context.Context, awinfeed.Feed, awinfeed.Programme) ([]awinfeed.Product, error)
}
type ProductWriter interface {
	Save(context.Context, any, bool, adminproducts.Actor, *adminproducts.ImportSource) (map[string]any, error)
}
type Result struct {
	Enabled  bool `json:"enabled"`
	Updated  int  `json:"updated"`
	Hidden   int  `json:"hidden"`
	Skipped  int  `json:"skipped"`
	Failed   int  `json:"failed"`
	Deferred bool `json:"deferred"`
}
type Service struct {
	Documents adminproducts.Store
	Products  ProductWriter
	Reader    Reader
	Now       func() time.Time
	// MaxProcessed may lower the production limit for bounded local rehearsals.
	MaxProcessed int
}

var ErrBusy = errors.New("Awin refresh is already running")
var ErrConflict = errors.New("Awin refresh state changed repeatedly")

const statePath = "adminAwinFeedSync/job"

var slug = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC().Truncate(time.Millisecond)
	}
	return time.Now().UTC().Truncate(time.Millisecond)
}
func text(value any) string { s, _ := value.(string); return s }
func clone(m map[string]any) map[string]any {
	out := map[string]any{}
	for k, v := range m {
		out[k] = v
	}
	return out
}
func number(v any) float64 {
	switch x := v.(type) {
	case json.Number:
		n, _ := strconv.ParseFloat(string(x), 64)
		return n
	case float64:
		return x
	case string:
		n, _ := strconv.ParseFloat(x, 64)
		return n
	}
	return 0
}
func (s *Service) state(ctx context.Context, change func(map[string]any) (map[string]any, error)) error {
	for attempt := 0; attempt < 5; attempt++ {
		docs, e := s.Documents.Get(ctx, []string{statePath}, nil)
		if e != nil {
			return e
		}
		next, e := change(docs[0].Data)
		if e != nil {
			return e
		}
		if next == nil {
			return nil
		}
		e = s.Documents.Commit(ctx, []documents.Write{{Path: statePath, Operation: "set", Data: next}}, []documents.Check{{Path: statePath, Version: docs[0].Version}})
		if e == nil {
			return nil
		}
		var conflict *documents.Error
		if !errors.As(e, &conflict) || conflict.Status != 409 {
			return e
		}
	}
	return ErrConflict
}
func (s *Service) Run(ctx context.Context) (result Result, err error) {
	result.Enabled = s.Reader != nil && s.Reader.Configured()
	if !result.Enabled {
		return result, nil
	}
	var random [20]byte
	if _, e := rand.Read(random[:]); e != nil {
		return result, e
	}
	lease := hex.EncodeToString(random[:])
	cursors := map[string]string{}
	err = s.state(ctx, func(old map[string]any) (map[string]any, error) {
		if number(old["lockUntil"]) > float64(s.now().UnixMilli()) {
			return nil, ErrBusy
		}
		// Retry reconstructs the cursor snapshot from the successful lease transaction.
		cursors = map[string]string{}
		if values, ok := old["cursors"].(map[string]any); ok {
			for k, v := range values {
				if str, ok := v.(string); ok {
					cursors[k] = str
				}
			}
		}
		next := clone(old)
		next["lease"] = lease
		next["lockUntil"] = json.Number(strconv.FormatInt(s.now().Add(330*time.Second).UnixMilli(), 10))
		return next, nil
	})
	if err != nil {
		return result, err
	}
	defer func() {
		// A cancelled worker still relinquishes its document lease. Never release a
		// successor's lease after recovery from a process crash or expired worker.
		cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		e := s.state(cleanup, func(current map[string]any) (map[string]any, error) {
			if current["lease"] != lease {
				return nil, nil
			}
			next := clone(current)
			next["cursors"] = cursorData(cursors)
			next["lockUntil"] = json.Number("0")
			return next, nil
		})
		if err == nil && e != nil {
			err = e
		}
	}()
	deadline := s.now().Add(220 * time.Second)
	processed := 0
	maximum := s.MaxProcessed
	if maximum < 1 || maximum > 2000 {
		maximum = 2000
	}
	programmes, e := s.Reader.Programmes(ctx)
	if e != nil {
		return result, e
	}
	feeds, e := s.Reader.Feeds(ctx, programmes)
	if e != nil {
		return result, e
	}
	for _, feed := range feeds {
		if !feed.Fresh {
			result.Skipped++
			continue
		}
		var programme *awinfeed.Programme
		for i := range programmes {
			if programmes[i].ID == feed.AdvertiserID {
				programme = &programmes[i]
				break
			}
		}
		if programme == nil {
			continue
		}
		sources, e := s.sources(ctx, feed, *programme)
		if e != nil {
			return result, e
		}
		if len(sources) == 0 {
			continue
		}
		// Cursor rotation gives every mapping a chance even when a feed exceeds the
		// per-run budget; completed versions are skipped on the next run.
		after := cursors[feed.ID]
		sort.SliceStable(sources, func(i, j int) bool {
			a, b := docID(sources[i]), docID(sources[j])
			if (a > after) != (b > after) {
				return a > after
			}
			return a < b
		})
		needs := false
		for _, source := range sources {
			if source.Data["awinFeedUpdatedAt"] != feed.UpdatedAt {
				needs = true
				break
			}
		}
		if !needs {
			continue
		}
		products, e := s.Reader.Products(ctx, feed, *programme)
		if e != nil {
			return result, e
		}
		if len(products) == 0 {
			return result, awinfeed.ErrCSV
		}
		records := map[string]awinfeed.Product{}
		for _, p := range products {
			records[p.ID] = p
		}
		for _, source := range sources {
			if e := ctx.Err(); e != nil {
				return result, e
			}
			if s.now().After(deadline) || processed >= maximum {
				result.Deferred = true
				break
			}
			cursors[feed.ID] = docID(source)
			if source.Data["awinFeedUpdatedAt"] == feed.UpdatedAt {
				result.Skipped++
				continue
			}
			processed++
			changed, available, e := s.refresh(ctx, source, feed, *programme, records)
			if e != nil {
				result.Failed++
				continue
			}
			if !changed {
				result.Skipped++
			} else if available {
				result.Updated++
			} else {
				result.Hidden++
			}
		}
		if result.Deferred {
			break
		}
	}
	err = s.state(ctx, func(current map[string]any) (map[string]any, error) {
		if current["lease"] != lease {
			return nil, nil
		}
		return map[string]any{"lease": lease, "cursors": cursorData(cursors), "lockUntil": json.Number("0"), "lastAt": map[string]any{documents.Timestamp: s.now().Format("2006-01-02T15:04:05.000Z")}, "lastResult": resultData(result)}, nil
	})
	return result, err
}
func cursorData(c map[string]string) map[string]any {
	out := map[string]any{}
	for k, v := range c {
		out[k] = v
	}
	return out
}
func resultData(r Result) map[string]any {
	var out map[string]any
	_ = documents.DecodeJSON(documents.JSON(r), &out)
	return out
}
func docID(d documents.Document) string { return d.Path[strings.LastIndexByte(d.Path, '/')+1:] }
func (s *Service) sources(ctx context.Context, feed awinfeed.Feed, p awinfeed.Programme) ([]documents.Document, error) {
	out := []documents.Document{}
	limit := 500
	q := documents.Query{Collection: "adminImportSources", Filters: []documents.Filter{{Field: "awinAdvertiserId", Operator: "==", Value: json.Number(strconv.FormatInt(p.ID, 10))}}, Order: []documents.Order{{Field: "__name__", Direction: "asc"}}, Limit: &limit}
	for {
		page, e := s.Documents.Query(ctx, q)
		if e != nil {
			return nil, e
		}
		for _, source := range page.Documents {
			if source.Data["awinFeedId"] == feed.ID {
				out = append(out, source)
			}
		}
		if len(page.Documents) < limit {
			break
		}
		after := docID(page.Documents[len(page.Documents)-1])
		q.After = &after
	}
	return out, nil
}
func (s *Service) refresh(ctx context.Context, source documents.Document, feed awinfeed.Feed, p awinfeed.Programme, records map[string]awinfeed.Product) (bool, bool, error) {
	link := source.Data
	id, ok := link["productId"].(string)
	offerID, hasOffer := link["awinOfferId"].(string)
	storeID, hasStore := link["awinStoreId"].(string)
	if !ok || !slug.MatchString(id) || !hasOffer || !hasStore {
		return false, false, nil
	}
	docs, e := s.Documents.Get(ctx, []string{"products/" + id}, nil)
	if e != nil {
		return false, false, e
	}
	if docs[0].Version == nil {
		return false, false, nil
	}
	value := adminproducts.DTO(id, docs[0].Data)
	offers, _ := value["offers"].([]any)
	var previous map[string]any
	for _, raw := range offers {
		offer, _ := raw.(map[string]any)
		if offer["id"] == offerID && offer["storeId"] == storeID && same(offer["externalId"], link["externalId"]) {
			previous = offer
			break
		}
	}
	if previous == nil {
		return false, false, nil
	}
	productID := jsString(link["awinProductId"])
	row, exists := records[productID]
	valid := exists && row.Price != nil && (row.InStock == nil || *row.InStock)
	available := valid && (previous["available"] == true || (row.InStock != nil && *row.InStock))
	replacement := clone(previous)
	replacement["available"] = available
	if valid {
		replacement["price"] = *row.Price
	}
	for i, raw := range offers {
		offer, _ := raw.(map[string]any)
		if offer["id"] == offerID {
			offers[i] = replacement
		}
	}
	value["offers"] = offers
	sourceInput := &adminproducts.ImportSource{Key: docID(source), ExternalID: jsString(link["externalId"]), StoreID: storeID, OfferID: offerID, Awin: &adminproducts.AwinFeed{AdvertiserID: json.Number(strconv.FormatInt(p.ID, 10)), FeedID: feed.ID, ProductID: productID, DestinationURL: jsString(link["awinDestinationUrl"]), UpdatedAt: feed.UpdatedAt}}
	_, e = s.Products.Save(ctx, value, false, adminproducts.Actor{UID: "system-awin"}, sourceInput)
	return e == nil, available, e
}
func same(a, b any) bool { return string(documents.JSON(a)) == string(documents.JSON(b)) }
func jsString(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	if v == nil {
		return "undefined"
	}
	return string(documents.JSON(v))
}
