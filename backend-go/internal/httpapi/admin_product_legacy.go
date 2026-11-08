package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"comparacel/backend/internal/adminproducts"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

// fixedProductVersion retains the legacy form's document-version precondition
// inside the transaction, including a retry after a concurrent raw-data edit.
type fixedProductVersion struct {
	adminproducts.Store
	path    string
	version *string
}

func (s fixedProductVersion) Commit(ctx context.Context, writes []documents.Write, checks []documents.Check) error {
	checks = append(checks, documents.Check{Path: s.path, Version: s.version})
	return s.Store.Commit(ctx, writes, checks)
}
func (s *Server) adminLegacyProductRoutes(r *gin.Engine, sessions *identity.Sessions) {
	r.PUT("/painel/produtos/:id", s.adminGuard(sessions, "products.edit"), func(c *gin.Context) {
		if !s.Config.WritesEnabled {
			s.failure(c, &documents.Error{Status: 503, Message: "Writes disabled during migration"})
			return
		}
		state := c.MustGet("adminSession").(*identity.Session)
		if state.User.Account.UID == nil {
			c.Status(403)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 400000)
		input := map[string]any{}
		form := !strings.HasPrefix(c.GetHeader("Content-Type"), "application/json")
		if form {
			if c.Request.ParseForm() != nil {
				c.Status(413)
				return
			}
			for key, values := range c.Request.PostForm {
				if len(values) != 1 {
					c.Status(422)
					return
				}
				input[key] = values[0]
			}
			if c.GetHeader("X-CSRF-TOKEN") == "" {
				c.Request.Header.Set("X-CSRF-TOKEN", c.Request.PostForm.Get("_token"))
			}
		} else {
			raw, e := io.ReadAll(c.Request.Body)
			if e != nil {
				c.Status(413)
				return
			}
			if documents.DecodeJSON(raw, &input) != nil {
				c.Status(422)
				return
			}
		}
		origin := c.GetHeader("Origin")
		if origin != "" && origin != s.Config.PublicOrigin && origin != s.Config.FrontendOrigin && origin != s.Config.AdminManagementOrigin || !sessions.CSRF(c.Request, state) {
			c.Status(419)
			return
		}
		version, ok := input["version"].(string)
		if !ok || len(version) != 64 {
			c.Status(422)
			return
		}
		for field, maximum := range map[string]int{"name": 300, "description": 50000, "brandId": 400, "category": 400, "imageUrl": 2000, "metaTitle": 70, "metaDescription": 160} {
			raw := input[field]
			value, ok := raw.(string)
			if raw == nil && (field == "description" || field == "imageUrl" || field == "metaTitle" || field == "metaDescription") {
				value = ""
				ok = true
			}
			if !ok || utf8.RuneCountInString(value) > maximum || (field == "name" || field == "brandId" || field == "category") && strings.TrimSpace(value) == "" {
				c.Status(422)
				return
			}
			input[field] = value
		}
		for _, field := range []string{"revision", "overallScore"} {
			var n float64
			var e error
			switch value := input[field].(type) {
			case string:
				n, e = strconv.ParseFloat(value, 64)
			case json.Number:
				n, e = value.Float64()
			default:
				e = errors.New("not numeric")
			}
			maximum := 10.0
			if field == "revision" {
				maximum = 9007199254740991
			}
			if e != nil || math.IsNaN(n) || math.IsInf(n, 0) || n < 0 || n > maximum || field == "revision" && n != math.Trunc(n) {
				c.Status(422)
				return
			}
			input[field] = json.Number(strconv.FormatFloat(n, 'f', -1, 64))
		}
		switch value := input["isActive"].(type) {
		case bool:
		case string:
			if value != "0" && value != "1" {
				c.Status(422)
				return
			}
			input["isActive"] = value == "1"
		case json.Number:
			if value != "0" && value != "1" {
				c.Status(422)
				return
			}
			input["isActive"] = value == "1"
		default:
			c.Status(422)
			return
		}
		path := "products/" + c.Param("id")
		docs, e := s.Store.Get(c.Request.Context(), []string{path}, nil)
		if e != nil {
			s.failure(c, e)
			return
		}
		if docs[0].Version == nil {
			c.Status(404)
			return
		}
		if *docs[0].Version != version {
			c.JSON(409, gin.H{"message": "Este produto mudou. Reabra a ficha antes de salvar."})
			return
		}
		product := adminproducts.DTO(c.Param("id"), docs[0].Data)
		for _, field := range []string{"name", "description", "brandId", "category", "imageUrl", "metaTitle", "metaDescription", "revision", "overallScore", "isActive"} {
			product[field] = input[field]
		}
		actor := adminproducts.Actor{UID: *state.User.Account.UID}
		if state.User.Account.Email != nil {
			actor.Email = *state.User.Account.Email
		}
		service := adminproducts.Service{Documents: fixedProductVersion{Store: s.Store, path: path, version: &version}, Now: s.Store.Now}
		if _, e = service.Save(c.Request.Context(), product, false, actor, nil); e != nil {
			s.nativeProductFailure(c, e)
			return
		}
		state.Data["status"] = "Produto salvo e catálogo atualizado."
		if e = sessions.Save(c.Request.Context(), c.Writer, c.Request, state, false); e != nil {
			s.failure(c, e)
			return
		}
		c.Redirect(302, "/painel/produtos/"+c.Param("id"))
	})
}
