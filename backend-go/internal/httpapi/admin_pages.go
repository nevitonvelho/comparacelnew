package httpapi

import (
	"bytes"
	"net/url"
	"regexp"
	"strconv"
	"unicode/utf8"

	"comparacel/backend/internal/admincatalog"
	"comparacel/backend/internal/adminui"
	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

var appAsset = regexp.MustCompile(`^(app|c)-[A-Za-z0-9_-]+\.js$`)

func (s *Server) adminPage(c *gin.Context) adminui.Page {
	state := c.MustGet("adminSession").(*identity.Session)
	access := c.MustGet("adminAccess").(identity.Access)
	origin, _ := url.Parse(s.Config.PublicOrigin)
	base := origin.Scheme + "://" + c.Request.Host + "/painel"
	csrf, _ := state.Data["_token"].(string)
	page := adminui.Page{Status: c.GetString("adminStatus"), Frontend: s.Config.FrontendOrigin, Management: s.Config.AdminManagementOrigin, Base: base, CSRF: csrf, Access: access, Name: state.User.Account.DisplayName}
	if state.User.Account.Email != nil {
		page.Email = *state.User.Account.Email
	}
	if state.User.Account.UID != nil {
		page.UID = *state.User.Account.UID
	}
	return page
}

func (s *Server) renderAdmin(c *gin.Context, name string, page adminui.Page) {
	var out bytes.Buffer
	if e := adminui.RenderPage(&out, name, page); e != nil {
		s.failure(c, e)
		return
	}
	c.Data(200, "text/html; charset=utf-8", out.Bytes())
}

func (s *Server) adminPageRoutes(r *gin.Engine, sessions *identity.Sessions) {
	catalog := &admincatalog.Catalog{Documents: s.Store}
	get(r, "/painel", s.adminGuard(sessions, ""), func(c *gin.Context) {
		page := s.adminPage(c)
		page.Title = "Visão geral"
		page.Module = "dashboard"
		stats, e := catalog.Dashboard(c.Request.Context(), s.Config.FrontendOrigin, page.Access.Allows("users.manage"))
		if e != nil {
			s.failure(c, e)
			return
		}
		page.Stats = stats
		s.renderAdmin(c, "dashboard", page)
	})
	// Asked when a panel tab becomes visible again: 204 while signed in, else 401.
	get(r, "/painel/sessao", s.adminGuard(sessions, ""), func(c *gin.Context) { c.Status(204) })
	get(r, "/painel/", s.adminGuard(sessions, ""), func(c *gin.Context) { c.Redirect(302, "/painel") })
	get(r, "/painel/produtos", s.adminGuard(sessions, "products.view"), func(c *gin.Context) {
		page := s.adminPage(c)
		page.Title = "Produtos"
		page.Module = "products"
		query, status, category, specs := c.Query("q"), c.Query("status"), c.Query("category"), c.Query("fichas")
		maxSpecs := -1
		switch specs {
		case "":
		case "0", "4", "8", "15":
			maxSpecs, _ = strconv.Atoi(specs)
		default:
			c.Status(422)
			return
		}
		number := 1
		var e error
		if value, ok := c.GetQuery("page"); ok {
			number, e = strconv.Atoi(value)
		}
		if e != nil || number < 1 || utf8.RuneCountInString(query) > 200 || utf8.RuneCountInString(category) > 191 || status != "" && status != "active" && status != "draft" {
			c.Status(422)
			return
		}
		rows, total, e := catalog.List(c.Request.Context(), query, status, category, maxSpecs, number, 25, true)
		if e != nil {
			s.failure(c, e)
			return
		}
		page.Categories, e = catalog.References(c.Request.Context(), "categories")
		if e != nil {
			s.failure(c, e)
			return
		}
		page.Products = &adminui.Products{Rows: rows, Query: query, Status: status, Category: category, Specs: specs, Total: total, Page: number}
		s.renderAdmin(c, "products", page)
	})
	for _, module := range adminui.Modules {
		if module.ID == "integracoes" {
			continue
		} // Wired with the native review queue.
		get(r, "/painel/"+module.ID, s.adminGuard(sessions, module.Permission), func(c *gin.Context) {
			page := s.adminPage(c)
			page.Title = module.Title
			page.Module = module.ID
			collection := map[string]string{"categorias": "categories", "marcas": "brands", "lojas": "stores"}[module.ID]
			if collection != "" {
				references, e := catalog.References(c.Request.Context(), collection)
				if e != nil {
					s.failure(c, e)
					return
				}
				page.References = references
			}
			if module.ID == "categorias" {
				settings, e := s.Store.Get(c.Request.Context(), []string{"siteSettings/categories"}, nil)
				if e != nil {
					s.failure(c, e)
					return
				}
				page.HomeLimit = 12
				if limit := settings[0].Data["homeLimit"]; limit != nil {
					page.HomeLimit = limit
				}
			}
			s.renderAdmin(c, module.ID, page)
		})
	}
	for _, kind := range []string{"blog", "stories"} {
		render := func(c *gin.Context) {
			page := s.adminPage(c)
			page.Module = kind
			page.Slug = c.Param("slug")
			page.Title = "Novo artigo"
			if kind == "stories" {
				page.Title = "Novo Web Story"
			}
			if page.Slug != "" {
				if len(page.Slug) > 140 || !validSlug(page.Slug) {
					c.Status(404)
					return
				}
				page.Title = "Editar artigo"
				if kind == "stories" {
					page.Title = "Editar Web Story"
				}
			}
			s.renderAdmin(c, kind+"-editor", page)
		}
		get(r, "/painel/"+kind+"/novo", s.adminGuard(sessions, "blog.manage"), render)
		get(r, "/painel/"+kind+"/:slug/editar", s.adminGuard(sessions, "blog.manage"), render)
	}
	product := func(c *gin.Context) {
		page := s.adminPage(c)
		page.Module = "products"
		page.Title = "Novo produto"
		page.CanSave = page.Access.Allows("products.create")
		var editable, merged any
		if id := c.Param("id"); id != "" {
			record, e := catalog.Find(c.Request.Context(), id)
			if e != nil {
				s.failure(c, e)
				return
			}
			page.Title = "Editar produto"
			page.ProductID = id
			page.CanSave = page.Access.Allows("products.edit")
			editable = admincatalog.Editable(record)
			merged = record.Data["mergedInto"]
		}
		var e error
		page.Brands, e = catalog.References(c.Request.Context(), "brands")
		if e != nil {
			s.failure(c, e)
			return
		}
		page.Categories, e = catalog.References(c.Request.Context(), "categories")
		if e != nil {
			s.failure(c, e)
			return
		}
		stores, e := catalog.References(c.Request.Context(), "stores")
		if e != nil {
			s.failure(c, e)
			return
		}
		page.Editor = map[string]any{"product": editable, "stores": stores, "mergedInto": merged}
		s.renderAdmin(c, "product", page)
	}
	get(r, "/painel/produtos/novo", s.adminGuard(sessions, "products.create"), product)
	get(r, "/painel/produtos/:id", s.adminGuard(sessions, "products.view"), product)
	// Compiled app. Names carry a content hash, so a release never reuses one.
	get(r, "/painel/assets/app/:asset", s.adminGuard(sessions, ""), func(c *gin.Context) {
		asset := c.Param("asset")
		if !appAsset.MatchString(asset) {
			c.Status(404)
			return
		}
		raw, e := adminui.Assets.ReadFile("assets/app/" + asset)
		if e != nil {
			c.Status(404)
			return
		}
		c.Header("Cache-Control", "private, max-age=31536000, immutable")
		c.Data(200, "application/javascript", raw)
	})
	get(r, "/painel/assets/blog-editor/:asset", s.adminGuard(sessions, "blog.manage"), func(c *gin.Context) {
		asset := c.Param("asset")
		if asset != "editorjs.js" && asset != "header.js" && asset != "list.js" && asset != "quote.js" && asset != "table.js" {
			c.Status(404)
			return
		}
		raw, e := adminui.Assets.ReadFile("assets/vendor/" + asset)
		if e != nil {
			s.failure(c, e)
			return
		}
		c.Data(200, "application/javascript", raw)
	})
}
