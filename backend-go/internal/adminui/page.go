package adminui

import (
	"encoding/json"
	"errors"
	"html/template"
	"io"
	"net/url"
	"strings"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/identity"
)

type Module struct{ ID, Title, Permission string }

// Modules are the screens behind the menu. The React app draws them; the
// permission is enforced by the route and only then offered in the menu.
var Modules = []Module{{"precos", "Preços para conferir", "products.view"}, {"blog", "Blog", "blog.manage"}, {"stories", "Web Stories", "blog.manage"}, {"seo", "SEO e desempenho", "seo.manage"}, {"extensao", "Extensão e automação", "import.manage"}, {"importar", "Importar produtos", "import.manage"}, {"integracoes", "Similares e duplicados", "products.view"}, {"categorias", "Categorias e home", "categories.manage"}, {"marcas", "Marcas", "brands.manage"}, {"lojas", "Lojas", "stores.manage"}, {"atividade", "Atividade", "audit.view"}, {"usuarios", "Usuários e acessos", "users.manage"}}

// Page is what a route hands to the React app, besides the session identity.
type Page struct {
	Title, Slug, Module, Frontend, Management, Base, CSRF, Name, Email, UID, ProductID string
	Status                                                                             string
	Access                                                                             identity.Access
	References, Brands, Categories                                                     []map[string]any
	HomeLimit                                                                          any
	CanSave                                                                            bool
	Editor, Stats                                                                      any
	Products                                                                           *Products
	Reviews                                                                            *Reviews
}

type Products struct {
	Rows                           []dbgen.ListAdminProductsRow
	Query, Status, Category, Specs string
	Total                          int64
	Page                           int
}

type Review struct {
	ID, Name, Source, External, Unknown string
	Score                               any
	Reasons                             []string
	Candidates                          []map[string]any
}
type Reviews struct {
	Items          []Review
	Page, Last     int
	Previous, Next string
}

func image(frontend, raw string) string {
	raw = strings.TrimSpace(raw)
	if strings.HasPrefix(raw, "/") && !strings.HasPrefix(raw, "//") {
		return strings.TrimRight(frontend, "/") + raw
	}
	u, e := url.Parse(raw)
	if e == nil && u.Scheme == "https" && u.Host != "" {
		return raw
	}
	return ""
}

// entry is the hashed name of the compiled app (admin-react), read once from
// the manifest the build writes next to it.
var entry = func() string {
	raw, e := Assets.ReadFile("assets/app/manifest.json")
	if e != nil {
		panic(e)
	}
	var manifest map[string]struct {
		File    string `json:"file"`
		IsEntry bool   `json:"isEntry"`
	}
	if e = json.Unmarshal(raw, &manifest); e != nil {
		panic(e)
	}
	for _, item := range manifest {
		if item.IsEntry {
			return item.File
		}
	}
	panic(errors.New("admin app entry missing"))
}()

const head = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="csrf-token" content="{{.CSRF}}"><link rel="icon" href="/painel/assets/icone.svg"><meta name="robots" content="noindex,nofollow"><title>{{.Title}} · ComparaCel</title><link rel="preload" href="/painel/assets/inter-ui.woff2" as="font" type="font/woff2" crossorigin><style>{{.CSS}}</style>`

var layout = template.Must(template.New("layout").Parse(head + `</head><body><div id="admin"><p class="boot">Abrindo o painel…</p></div><noscript><p class="boot">O painel precisa de JavaScript ativado no navegador.</p></noscript><script id="admin-config" type="application/json">{{.Config}}</script><script type="module" data-app src="/painel/assets/app/{{.Entry}}"></script></body></html>`))

type shell struct {
	CSRF, Title, Entry string
	CSS                template.CSS
	Config             template.JS
}

func styles() (template.CSS, error) {
	raw, e := Assets.ReadFile("assets/admin.css")
	return template.CSS(raw), e
}

// RenderPage writes the HTML shell. json.Marshal escapes <, >, &, U+2028 and
// U+2029, so the data cannot close the script element it is placed in.
func RenderPage(w io.Writer, view string, page Page) error {
	nav := []map[string]string{}
	for _, module := range Modules {
		if page.Access.Allows(module.Permission) {
			nav = append(nav, map[string]string{"id": module.ID, "title": module.Title})
		}
	}
	data := map[string]any{"view": view, "module": page.Module, "title": page.Title, "slug": page.Slug, "productId": page.ProductID, "status": page.Status, "canSave": page.CanSave, "references": page.References, "brands": page.Brands, "categories": page.Categories, "homeLimit": page.HomeLimit, "stats": page.Stats, "editor": page.Editor, "reviews": page.Reviews}
	if list := page.Products; list != nil {
		rows := make([]map[string]any, 0, len(list.Rows))
		for _, row := range list.Rows {
			rows = append(rows, map[string]any{"id": row.FirebaseID, "name": row.Name, "category": row.CategorySlug.String, "active": row.IsActive, "specs": row.SpecCount, "cents": row.BestPriceCents.Int64, "image": image(page.Frontend, row.ImageUrl.String)})
		}
		data["products"] = map[string]any{"rows": rows, "query": list.Query, "status": list.Status, "category": list.Category, "specs": list.Specs, "total": list.Total, "page": list.Page}
	}
	permissions := page.Access.Permissions
	if permissions == nil {
		permissions = []string{}
	}
	config, e := json.Marshal(map[string]any{"base": page.Base, "site": page.Frontend, "management": page.Management, "uid": page.UID, "name": page.Name, "email": page.Email, "role": page.Access.Role, "permissions": permissions, "nav": nav, "page": data})
	if e != nil {
		return e
	}
	css, e := styles()
	if e != nil {
		return e
	}
	return layout.Execute(w, shell{CSRF: page.CSRF, Title: page.Title, Entry: entry, CSS: css, Config: template.JS(config)})
}
