package adminui

import (
	"bytes"
	"embed"
	"encoding/json"
	"fmt"
	"html/template"
	"io"
	"math"
	"net/url"
	"strconv"
	"strings"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/identity"
)

//go:embed templates
var pageFiles embed.FS

type Module struct{ ID, Title, Permission string }

var Modules = []Module{{"precos", "Preços para conferir", "products.view"}, {"blog", "Blog", "blog.manage"}, {"stories", "Web Stories", "blog.manage"}, {"seo", "SEO e desempenho", "seo.manage"}, {"extensao", "Extensão e automação", "import.manage"}, {"importar", "Importar produtos", "import.manage"}, {"integracoes", "Integrações e similaridade", "products.view"}, {"awin", "Awin e feeds de produtos", "import.manage"}, {"categorias", "Categorias e home", "categories.manage"}, {"marcas", "Marcas", "brands.manage"}, {"lojas", "Lojas", "stores.manage"}, {"atividade", "Atividade", "audit.view"}, {"usuarios", "Usuários e acessos", "users.manage"}}

type Page struct {
	Title, Slug, Module, Frontend, Management, Base, CSRF, Name, Email, UID, ProductID string
	Status                                                                             string
	Access                                                                             identity.Access
	References, Brands, Categories                                                     []map[string]any
	HomeLimit                                                                          any
	CanSave                                                                            bool
	EditorJSON, ConfigJSON                                                             template.JS
	Content                                                                            template.HTML
	CSS                                                                                template.CSS
	Nav                                                                                []Module
	BlogEditor                                                                         bool
	Products                                                                           any
	Reviews                                                                            any
	Stats                                                                              any
}

type Products struct {
	Rows                                    []dbgen.ListAdminProductsRow
	Query, Status, Category, Specs, Previous, Next string
	Total                                   int64
	Page, Last                              int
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

func count(value int64) string {
	s := strconv.FormatInt(value, 10)
	for i := len(s) - 3; i > 0 && s[i-1] != '-'; i -= 3 {
		s = s[:i] + "." + s[i:]
	}
	return s
}
func money(value int64) string {
	negative := ""
	if value < 0 {
		negative = "-"
	}
	whole := value / 100
	fraction := value % 100
	if fraction < 0 {
		fraction = -fraction
	}
	if whole < 0 {
		whole = -whole
	}
	return "R$ " + negative + count(whole) + fmt.Sprintf(",%02d", fraction)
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

func coalesce(values ...any) any {
	for _, value := range values {
		if value != nil {
			return value
		}
	}
	return ""
}
func icon(name string) template.HTML {
	if strings.ContainsAny(name, "/\\.") {
		return ""
	}
	raw, e := Assets.ReadFile("assets/icons/" + name + ".svg")
	if e != nil {
		return ""
	}
	return template.HTML(raw)
}

var pageTemplates = template.Must(template.New("pages").Funcs(template.FuncMap{"inc": func(i int) int { return i + 1 }, "percent": func(v, max int64) int { return int(math.Round(float64(v) / float64(max) * 100)) }, "coalesce": coalesce, "icon": icon, "count": count, "money": money, "image": image}).ParseFS(pageFiles, "templates/*.gohtml"))

var layout = template.Must(template.New("layout").Funcs(template.FuncMap{"icon": icon}).Parse(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="csrf-token" content="{{.CSRF}}"><link rel="icon" href="/painel/assets/brand-icon.svg"><meta name="robots" content="noindex,nofollow"><title>{{.Title}} · ComparaCel</title><link rel="preload" href="/painel/assets/inter.woff2" as="font" type="font/woff2" crossorigin><style>@font-face{font-family:Inter;src:url('/painel/assets/inter.woff2') format('woff2');font-style:normal;font-weight:100 900;font-display:swap}{{.CSS}}</style></head><body><header class="admin-header"><a class="logo" href="/painel" aria-label="ComparaCel — painel"><img src="/painel/assets/logo-2026.png" alt="ComparaCel" width="250" height="55"></a><span class="header-label">CENTRAL DE GESTÃO</span><div><a class="back-to-site" aria-label="Voltar ao site" href="{{.Frontend}}"><span>Voltar ao site</span> {{icon "external"}}</a> <form class="inline" method="post" action="/painel/sair"><input type="hidden" name="_token" value="{{.CSRF}}"><button>{{icon "logout"}} Sair</button></form></div></header><div class="shell"><aside><p class="nav-label">SEU NEGÓCIO</p><h2>Administração</h2><nav aria-label="Menu administrativo"><a href="/painel" {{if eq .Module "dashboard"}}class="active"{{end}}><span class="nav-icon">{{icon "dashboard"}}</span>Visão geral</a>{{if .Access.Allows "products.view"}}<a href="/painel/produtos" {{if eq .Module "products"}}class="active"{{end}}><span class="nav-icon">{{icon "products"}}</span>Produtos</a>{{end}}{{range .Nav}}<a href="/painel/{{.ID}}" {{if eq $.Module .ID}}class="active"{{end}}><span class="nav-icon">{{icon .ID}}</span>{{.Title}}</a>{{end}}</nav><div class="sidebar-account"><div><strong>{{.Name}}</strong><small>{{.Email}}</small></div></div></aside><main>{{if .Status}}<div class="notice">{{.Status}}</div>{{end}}<div id="message" role="status" aria-live="polite" hidden></div>{{.Content}}</main></div><script id="admin-config" type="application/json">{{.ConfigJSON}}</script>{{if .BlogEditor}}<script src="/painel/assets/blog-editor/editorjs.js" defer></script><script src="/painel/assets/blog-editor/header.js" defer></script><script src="/painel/assets/blog-editor/list.js" defer></script><script src="/painel/assets/blog-editor/quote.js" defer></script>{{end}}<script src="/painel/assets/admin.js" defer></script></body></html>`))

// ScriptJSON escapes <, >, &, U+2028 and U+2029 before entering a script tag.
// Only JSON produced by this function is marked trusted for that context.
func ScriptJSON(value any) (template.JS, error) {
	raw, e := json.Marshal(value)
	return template.JS(raw), e
}

func RenderPage(w io.Writer, name string, page Page) error {
	var body bytes.Buffer
	if e := pageTemplates.ExecuteTemplate(&body, name+".gohtml", page); e != nil {
		return e
	}
	page.Content = template.HTML(body.String())
	css, e := Assets.ReadFile("assets/admin.css")
	if e != nil {
		return e
	}
	page.CSS = template.CSS(css)
	for _, module := range Modules {
		if page.Access.Allows(module.Permission) {
			page.Nav = append(page.Nav, module)
		}
	}
	page.ConfigJSON, e = ScriptJSON(map[string]any{"base": page.Base, "site": page.Frontend, "management": page.Management, "uid": page.UID, "permissions": page.Access.Permissions, "role": page.Access.Role})
	if e != nil {
		return e
	}
	return layout.Execute(w, page)
}
