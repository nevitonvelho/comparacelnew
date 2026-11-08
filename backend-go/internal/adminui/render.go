package adminui

import (
	"embed"
	"encoding/json"
	"html/template"
	"io"
)

//go:embed assets
var Assets embed.FS

type Login struct {
	Frontend, CSRF string
	CSS            template.CSS
}

var login = template.Must(template.New("login").Parse(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="csrf-token" content="{{.CSRF}}"><link rel="icon" href="/painel/assets/brand-icon.svg"><meta name="robots" content="noindex,nofollow"><title>Entrar · ComparaCel</title><style>@font-face{font-family:Inter;src:url('/painel/assets/inter.woff2') format('woff2');font-style:normal;font-weight:100 900;font-display:swap}{{.CSS}}</style></head><body><header class="admin-header"><a class="logo" href="/painel" aria-label="ComparaCel — painel"><img src="/painel/assets/logo-2026.png" alt="ComparaCel" width="250" height="55"></a><span class="header-label">CENTRAL DE GESTÃO</span><div><a class="back-to-site" href="{{.Frontend}}">Voltar ao site</a></div></header><main class="login"><section class="card login-card"><p class="eyebrow">CENTRAL DE GESTÃO COMPARACEL</p><h1>Acesse seu painel</h1><p class="login-description">Produtos, ofertas e conteúdo em um só lugar.</p><p class="muted">Entre com sua conta Google autorizada para gerenciar o site.</p><a class="button primary login-action" href="/painel/google">Entrar com Google →</a><p class="login-signature">Compare antes. Escolha melhor.</p></section></main></body></html>`))

func RenderLogin(w io.Writer, frontend, csrf string) error {
	css, e := Assets.ReadFile("assets/admin.css")
	if e != nil {
		return e
	}
	return login.Execute(w, Login{Frontend: frontend, CSRF: csrf, CSS: template.CSS(css)})
}

var callback = template.Must(template.New("callback").Parse(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Login · ComparaCel</title></head><body><p>{{if .OK}}Login concluído.{{else}}Não foi possível entrar. Tente novamente.{{end}}</p><a href="{{.Continue}}">Continuar</a><script nonce="{{.Nonce}}">const origin={{.OriginJSON}};const ok={{.OK}};if(window.opener){window.opener.postMessage({type:'comparacel-google-login',ok},origin);window.close();}else if(ok){window.location.replace({{.ContinueJSON}});}</script></body></html>`))

func RenderCallback(w io.Writer, origin, nonce string, ok, native bool) error {
	target := origin + "/"
	if native {
		target = origin + "/painel"
	}
	originJSON, e := json.Marshal(origin)
	if e != nil {
		return e
	}
	targetJSON, e := json.Marshal(target)
	if e != nil {
		return e
	}
	return callback.Execute(w, struct {
		Nonce, Continue          string
		OriginJSON, ContinueJSON template.JS
		OK                       bool
	}{nonce, target, template.JS(originJSON), template.JS(targetJSON), ok})
}
