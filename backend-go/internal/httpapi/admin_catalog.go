package httpapi

import (
	"net/url"
	"strconv"
	"unicode/utf8"

	"comparacel/backend/internal/admincatalog"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

func (s *Server) adminCatalogRoutes(r *gin.Engine, sessions *identity.Sessions) {
	catalog := &admincatalog.Catalog{Documents: s.Store}
	get(r, "/painel/referencias", s.adminGuard(sessions, ""), func(c *gin.Context) {
		out := gin.H{}
		for _, collection := range []string{"categories", "brands", "stores"} {
			items, e := catalog.References(c.Request.Context(), collection)
			if e != nil {
				s.failure(c, e)
				return
			}
			out[collection] = items
		}
		c.JSON(200, out)
	})
	get(r, "/painel/produto-dados/:id", s.adminGuard(sessions, "products.view"), func(c *gin.Context) {
		product, e := catalog.Find(c.Request.Context(), c.Param("id"))
		if e != nil {
			s.failure(c, e)
			return
		}
		c.JSON(200, admincatalog.Editable(product))
	})
	get(r, "/painel/precos-dados", s.adminGuard(sessions, "products.view"), func(c *gin.Context) {
		products, e := catalog.Prices(c.Request.Context())
		if e != nil {
			s.failure(c, e)
			return
		}
		c.JSON(200, gin.H{"products": products})
	})
	get(r, "/painel/modulos/produtos", s.adminGuard(sessions, "products.view"), func(c *gin.Context) {
		query := c.Query("q")
		page := 1
		var e error
		if value, ok := c.GetQuery("page"); ok {
			page, e = strconv.Atoi(value)
		}
		if e != nil || page < 1 || utf8.RuneCountInString(query) > 200 {
			s.failure(c, &documents.Error{Status: 422, Message: "Invalid query or page"})
			return
		}
		products, total, e := catalog.List(c.Request.Context(), query, "", "", -1, page, 100, false)
		if e != nil {
			s.failure(c, e)
			return
		}
		data := []any{}
		for _, product := range products {
			data = append(data, gin.H{"id": product.FirebaseID, "name": product.Name})
		}
		origin, _ := url.Parse(s.Config.PublicOrigin)
		path := origin.Scheme + "://" + c.Request.Host + "/painel/modulos/produtos"
		if raw := c.Request.URL.RawQuery; raw != "" {
			path += "?" + raw
		}
		c.JSON(200, paginateSized(data, int(total), page, 100, path))
	})
}
