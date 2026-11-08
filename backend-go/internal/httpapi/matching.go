package httpapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"unicode/utf8"

	"comparacel/backend/internal/catalogprojection"
	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/matching"
	"comparacel/backend/internal/productidentity"
	"github.com/gin-gonic/gin"
)

func validSlug(value string) bool {
	if len(value) == 0 || len(value) > 400 {
		return false
	}
	for i, r := range value {
		if r >= 'a' && r <= 'z' || r >= '0' && r <= '9' {
			continue
		}
		if r != '-' || i == 0 || i == len(value)-1 || value[i-1] == '-' {
			return false
		}
	}
	return true
}
func allowedKeys(object map[string]any, keys string) bool {
	for key := range object {
		if !strings.Contains(","+keys+",", ","+key+",") {
			return false
		}
	}
	return true
}

type inputErrors struct {
	fields   map[string][]string
	messages []string
}

func (e *inputErrors) add(field, message string) {
	if e.fields == nil {
		e.fields = map[string][]string{}
	}
	e.fields[field] = append(e.fields[field], message)
	e.messages = append(e.messages, message)
}
func (e *inputErrors) reply(c *gin.Context) bool {
	if len(e.messages) == 0 {
		return false
	}
	message := e.messages[0]
	if len(e.messages) > 1 {
		suffix := "errors"
		if len(e.messages) == 2 {
			suffix = "error"
		}
		message += fmt.Sprintf(" (and %d more %s)", len(e.messages)-1, suffix)
	}
	c.JSON(422, gin.H{"message": message, "errors": e.fields})
	return true
}
func checkText(errors *inputErrors, data map[string]any, key, path string, required bool, maximum int) string {
	value, exists := data[key]
	if !exists || value == nil {
		if required {
			errors.add(path, "The "+path+" field is required.")
		}
		return ""
	}
	text, ok := value.(string)
	if !ok {
		errors.add(path, "The "+path+" field must be a string.")
		return ""
	}
	text = strings.TrimSpace(text)
	data[key] = text
	if text == "" {
		data[key] = nil
	}
	if text == "" && required {
		errors.add(path, "The "+path+" field is required.")
	}
	if utf8.RuneCountInString(text) > maximum {
		errors.add(path, fmt.Sprintf("The %s field must not be greater than %d characters.", path, maximum))
	}
	return text
}
func (s *Server) matchingRoutes(r *gin.Engine, internal *gin.RouterGroup) {
	service := matching.New(s.Store, s.Config.CatalogMatching)
	if s.MatchingUUID != nil {
		service.UUID = s.MatchingUUID
	}
	r.POST("/api/v1/internal/catalog-match", func(c *gin.Context) {
		expected := sha256.Sum256([]byte("Bearer " + s.Config.ServiceToken))
		actual := sha256.Sum256([]byte(c.GetHeader("Authorization")))
		if subtle.ConstantTimeCompare(expected[:], actual[:]) != 1 {
			c.AbortWithStatusJSON(403, gin.H{"message": "This action is unauthorized."})
			return
		}
		c.Next()
	}, s.limit(), func(c *gin.Context) {
		if !s.Config.WritesEnabled {
			s.failure(c, &documents.Error{Status: 503, Message: "Writes disabled during migration"})
			return
		}
		var input map[string]any
		if e := decodeLimit(c, &input, 600000); e != nil {
			s.failure(c, e)
			return
		}
		errors := &inputErrors{}
		purpose := "product"
		if value, exists := input["purpose"]; exists {
			purpose, _ = value.(string)
			if purpose != "product" && purpose != "offer" && purpose != "audit" {
				errors.add("purpose", "The selected purpose is invalid.")
			}
		}
		target := checkText(errors, input, "target_product_id", "target_product_id", false, 400)
		if target != "" && !validSlug(target) {
			errors.add("target_product_id", "The target_product_id field format is invalid.")
		}
		if (purpose == "offer" || purpose == "audit") && target == "" {
			errors.add("target_product_id", "The target_product_id field is required when purpose is "+purpose+".")
		}
		capture, ok := input["capture"].(map[string]any)
		if !ok || len(capture) == 0 {
			errors.add("capture", "The capture field is required.")
			errors.reply(c)
			return
		}
		if !allowedKeys(capture, "source,external_id,name,brand,category,specs,gtin,ean,upc,mpn,model,item_condition,visual") {
			errors.add("capture", "The capture field must be an array.")
		}
		source := checkText(errors, capture, "source", "capture.source", true, 100)
		if source != "amazon" && source != "mercadolivre" && source != "magalu" && source != "shopee" && source != "kabum" {
			errors.add("capture.source", "The selected capture.source is invalid.")
		}
		external := checkText(errors, capture, "external_id", "capture.external_id", true, 160)
		if external != "" {
			for _, char := range external {
				if !(char >= 'a' && char <= 'z' || char >= 'A' && char <= 'Z' || char >= '0' && char <= '9' || char == '_' || char == '-') {
					errors.add("capture.external_id", "The capture.external_id field format is invalid.")
					break
				}
			}
		}
		checkText(errors, capture, "name", "capture.name", true, 300)
		for _, field := range []struct {
			name  string
			limit int
		}{{"brand", 120}, {"category", 191}, {"gtin", 30}, {"ean", 30}, {"upc", 30}, {"mpn", 120}, {"model", 120}} {
			checkText(errors, capture, field.name, "capture."+field.name, false, field.limit)
		}
		if condition, exists := capture["item_condition"]; exists && condition != "new" && condition != "used" && condition != "unknown" {
			errors.add("capture.item_condition", "The selected capture.item_condition is invalid.")
		}
		if entries, exists := capture["specs"]; exists {
			specs, ok := entries.([]any)
			if !ok {
				errors.add("capture.specs", "The capture.specs field must be an array.")
			} else if len(specs) > 200 {
				errors.add("capture.specs", "The capture.specs field must not have more than 200 items.")
			} else {
				for i, value := range specs {
					path := fmt.Sprintf("capture.specs.%d", i)
					spec, ok := value.(map[string]any)
					if !ok || !allowedKeys(spec, "name,value,value_text,display,value_number,unit,slug,keySlug") {
						errors.add(path, "The "+path+" field must be an array.")
						continue
					}
					checkText(errors, spec, "name", path+".name", true, 200)
					for _, field := range []struct {
						name  string
						limit int
					}{{"value", 2000}, {"value_text", 2000}, {"display", 2000}, {"unit", 30}, {"slug", 200}, {"keySlug", 200}} {
						checkText(errors, spec, field.name, path+"."+field.name, false, field.limit)
					}
					if n := spec["value_number"]; n != nil {
						if _, e := strconv.ParseFloat(productidentity.String(n), 64); e != nil {
							errors.add(path+".value_number", "The "+path+".value_number field must be a number.")
						}
					}
				}
			}
		}
		if value, exists := capture["visual"]; exists {
			visual, ok := value.(map[string]any)
			if !ok || !allowedKeys(visual, "method,similarity,informative") {
				errors.add("capture.visual", "The capture.visual field must be an array.")
			} else {
				if visual["method"] != "normalized_pixels_v1" {
					errors.add("capture.visual.method", "The selected capture.visual.method is invalid.")
				}
				n, e := strconv.ParseFloat(productidentity.String(visual["similarity"]), 64)
				if e != nil || n < 0 || n > 1 {
					errors.add("capture.visual.similarity", "The capture.visual.similarity field must be between 0 and 1.")
				}
				if _, ok := visual["informative"].(bool); !ok {
					errors.add("capture.visual.informative", "The capture.visual.informative field must be true or false.")
				}
			}
		}
		if errors.reply(c) {
			return
		}
		result, e := service.Decide(c.Request.Context(), capture, target, purpose)
		if e != nil {
			s.failure(c, e)
			return
		}
		c.JSON(200, result)
	})
	internal.POST("/catalog-match-awin", func(c *gin.Context) {
		var input struct {
			Checks []map[string]any `json:"checks"`
		}
		if e := decodeLimit(c, &input, 300000); e != nil {
			s.failure(c, e)
			return
		}
		errors := &inputErrors{}
		if len(input.Checks) < 1 || len(input.Checks) > 100 {
			errors.add("checks", "The checks field must contain between 1 and 100 items.")
		}
		seen := map[string]bool{}
		ids := []string{}
		for i, check := range input.Checks {
			path := fmt.Sprintf("checks.%d", i)
			if !allowedKeys(check, "key,product_id,capture") {
				errors.add(path, "The "+path+" field must be an array.")
			}
			key := checkText(errors, check, "key", path+".key", true, 160)
			if seen[key] {
				errors.add(path+".key", "The "+path+".key field has a duplicate value.")
			}
			seen[key] = true
			id := checkText(errors, check, "product_id", path+".product_id", true, 400)
			if !validSlug(id) {
				errors.add(path+".product_id", "The "+path+".product_id field format is invalid.")
			}
			ids = append(ids, id)
			capture, ok := check["capture"].(map[string]any)
			if !ok || !allowedKeys(capture, "name,brand,ean,mpn,model") {
				errors.add(path+".capture", "The "+path+".capture field must be an array.")
				continue
			}
			checkText(errors, capture, "name", path+".capture.name", true, 300)
			for _, field := range []struct {
				name  string
				limit int
			}{{"brand", 120}, {"ean", 50}, {"mpn", 100}, {"model", 100}} {
				checkText(errors, capture, field.name, path+".capture."+field.name, false, field.limit)
			}
		}
		if errors.reply(c) {
			return
		}
		products, e := catalogprojection.Products(c.Request.Context(), dbgen.New(s.Store.Pool), ids)
		if e != nil {
			s.failure(c, e)
			return
		}
		decisions := []any{}
		for _, check := range input.Checks {
			id := check["product_id"].(string)
			product, exists := products[id]
			comparison := productidentity.AwinResult{Reasons: []string{}, Conflicts: []string{"Ficha de destino não encontrada"}, Unknown: []string{}}
			if exists {
				comparison = productidentity.Awin(product.Data, check["capture"].(map[string]any), service.Options.Safe)
			}
			decisions = append(decisions, gin.H{"key": check["key"], "product_id": id, "revision": matching.Number(product.Data["adminRevision"]), "exact": comparison.Exact, "reasons": comparison.Reasons, "conflicts": comparison.Conflicts, "unknown": comparison.Unknown})
		}
		c.JSON(200, gin.H{"decisions": decisions})
	})
	internal.POST("/catalog-match-reviews", s.matchingReviews)
}

func (s *Server) matchingReviews(c *gin.Context) {
	var input struct {
		Page json.RawMessage `json:"page"`
	}
	if e := decode(c, &input); e != nil {
		s.failure(c, e)
		return
	}
	page := 1
	if len(input.Page) > 0 {
		value, e := strconv.Atoi(strings.Trim(string(input.Page), `"`))
		if e == nil && value > 0 && value <= 100000000 {
			page = value
		}
	}
	q := dbgen.New(s.Store.Pool)
	total, e := q.CountMatchingReviews(c.Request.Context())
	if e != nil {
		s.failure(c, e)
		return
	}
	rows, e := q.PendingMatchingReviews(c.Request.Context(), int64((page-1)*25))
	if e != nil {
		s.failure(c, e)
		return
	}
	data := []any{}
	for _, row := range rows {
		var capture, decision any
		if documents.DecodeJSON(row.Capture, &capture) != nil || documents.DecodeJSON(row.Decision, &decision) != nil {
			s.failure(c, fmt.Errorf("invalid matching review JSON"))
			return
		}
		data = append(data, gin.H{"id": row.ListingHash, "decision_id": row.DecisionID, "capture": capture, "decision": decision, "updated_at": row.UpdatedAt.Time.UTC().Format("2006-01-02 15:04:05")})
	}
	c.JSON(200, paginate(data, int(total), page, s.Config.PublicOrigin+"/api/v1/internal/catalog-match-reviews"))
}
