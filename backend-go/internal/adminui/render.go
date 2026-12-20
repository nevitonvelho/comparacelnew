package adminui

import (
	"embed"
	"encoding/json"
	"html/template"
	"io"
)

//go:embed assets
var Assets embed.FS

var login = template.Must(template.New("login").Parse(head + `</head><body class="login"><main><section class="login-brand"><a href="{{.Frontend}}"><img src="/painel/assets/logo-escuro.svg" alt="ComparaCel" width="220" height="64"></a><div><h2>Produtos, ofertas e conteúdo em um só lugar.</h2><p>Compare antes. Escolha melhor.</p></div></section><section class="login-form"><div><img class="login-logo" src="/painel/assets/logo-claro.svg" alt="ComparaCel" width="184" height="54"><h1>Acesse o painel</h1><p>Entre com a conta Google autorizada a gerenciar o site.</p><a class="login-button" href="/painel/google">Entrar com Google</a><a class="login-back" href="{{.Frontend}}">Voltar ao site</a></div></section></main></body></html>`))

func RenderLogin(w io.Writer, frontend, csrf string) error {
	css, e := styles()
	if e != nil {
		return e
	}
	return login.Execute(w, struct {
		Frontend, CSRF, Title string
		CSS                   template.CSS
	}{frontend, csrf, "Entrar", css})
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
