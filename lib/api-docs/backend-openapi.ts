// OpenAPI description of the Go backend (backend-go/internal/httpapi). It runs
// on its own host, so "Try it out" only works against it when CORS allows it;
// treat this spec mainly as a map of what exists.

type Schema = Record<string, unknown>;
const json = (schema: Schema = { type: "object" }, description = "OK") => ({ description, content: { "application/json": { schema } } });
const body = (schema: Schema = { type: "object" }) => ({ required: true, content: { "application/json": { schema } } });
const html = { description: "Página HTML do painel", content: { "text/html": {} } };
const redirect = (description: string) => ({ description });
const service = { security: [{ serviceToken: [] }] };
const panel = (permission: string) => ({ security: [{ adminSession: [] }], "x-permission": permission, description: `**Permissão:** \`${permission}\`` });
const path = (name: string, description: string) => ({ name, in: "path", required: true, description, schema: { type: "string" } });

export const backendOpenApi = {
  openapi: "3.1.0",
  info: {
    title: "ComparaCel — Backend Go",
    version: "1.0.0",
    description: [
      "Rotas registradas em `backend-go/internal/httpapi` (Gin).",
      "",
      "- `serviceToken`: `Authorization: Bearer <LARAVEL_API_TOKEN>` — usado pelo site para falar com o backend. Nunca exponha no navegador.",
      "- `adminSession`: cookie de sessão do painel em `/painel`.",
      "",
      "Respostas de erro: `{ \"message\": \"...\" }`.",
    ].join("\n"),
  },
  servers: [{ url: "https://api.comparacel.com.br", description: "Produção" }, { url: "http://127.0.0.1:8000", description: "Local" }],
  tags: [
    { name: "Saúde" }, { name: "Documentos (interno)" }, { name: "Mídia" }, { name: "Identidade" },
    { name: "Correspondência de catálogo" }, { name: "Painel · Login" }, { name: "Painel · Páginas" }, { name: "Painel · Dados" },
  ],
  components: {
    securitySchemes: {
      serviceToken: { type: "http", scheme: "bearer", description: "LARAVEL_API_TOKEN (token de serviço)." },
      adminSession: { type: "apiKey", in: "cookie", name: "comparacel_backend_session" },
      userSession: { type: "apiKey", in: "cookie", name: "comparacel_backend_session" },
    },
  },
  paths: {
    "/": { get: { tags: ["Saúde"], summary: "Identificação do serviço", responses: { 200: json() } } },
    "/up": { get: { tags: ["Saúde"], summary: "Liveness", responses: { 200: json() } } },
    "/healthz": { get: { tags: ["Saúde"], summary: "Liveness", responses: { 200: json() } } },
    "/readyz": { get: { tags: ["Saúde"], summary: "Readiness (banco/Redis)", responses: { 200: json(), 503: json({}, "Não pronto") } } },

    "/api/v1/internal/get": { post: { tags: ["Documentos (interno)"], summary: "Lê documentos por caminho", ...service, requestBody: body(), responses: { 200: json() } } },
    "/api/v1/internal/query": { post: { tags: ["Documentos (interno)"], summary: "Consulta coleção (filtros, ordem, cursor, projeção)", ...service, requestBody: body(), responses: { 200: json() } } },
    "/api/v1/internal/count": { post: { tags: ["Documentos (interno)"], summary: "Conta documentos de uma consulta", ...service, requestBody: body(), responses: { 200: json() } } },
    "/api/v1/internal/commit": { post: { tags: ["Documentos (interno)"], summary: "Grava lote atômico com checks otimistas", ...service, requestBody: body(), responses: { 200: json(), 409: json({}, "Check de versão falhou"), 503: json({}, "Escrita desativada") } } },
    "/api/v1/internal/metrics": { get: { tags: ["Documentos (interno)"], summary: "Métricas internas do serviço", ...service, responses: { 200: json() } } },

    "/api/v1/internal/images": { post: { tags: ["Mídia"], summary: "Mapa nome → URL de imagens", ...service, requestBody: body({ type: "object", properties: { names: { type: "array", items: { type: "string" } } } }), responses: { 200: json({ type: "object", properties: { images: { type: "object" } } }) } } },
    "/api/v1/internal/upload": { post: { tags: ["Mídia"], summary: "Upload base64 de mídia", ...service, requestBody: body(), responses: { 200: json({ type: "object", properties: { url: { type: "string" } } }), 503: json({}, "Escrita desativada") } } },
    "/api/v1/media/{hash}": { get: { tags: ["Mídia"], summary: "Arquivo de mídia imutável", parameters: [path("hash", "SHA-256 (64 hex)")], responses: { 200: { description: "Arquivo", content: { "image/*": {} } }, 404: json({}, "Não encontrado") } } },

    "/api/v1/internal/auth-users": { post: { tags: ["Identidade"], summary: "Lista contas (envelope compatível com Firebase, paginado)", ...service, requestBody: body(), responses: { 200: json() } } },
    "/api/v1/internal/auth-mobile": { post: { tags: ["Identidade"], summary: "Autenticação do app móvel", ...service, requestBody: body(), responses: { 200: json() } } },
    "/auth/session": {
      get: { tags: ["Identidade"], summary: "Sessão atual do usuário", security: [{ userSession: [] }], responses: { 200: json() } },
      delete: { tags: ["Identidade"], summary: "Encerra a sessão", security: [{ userSession: [] }], responses: { 200: json() } },
    },
    "/auth/identity": { get: { tags: ["Identidade"], summary: "Identidade da sessão (token de serviço + cookie do usuário)", security: [{ serviceToken: [], userSession: [] }], responses: { 200: json(), 401: json({}, "Sem sessão") } } },
    "/auth/google": { post: { tags: ["Identidade"], summary: "Login com Firebase ID token", requestBody: body({ type: "object", properties: { idToken: { type: "string" } } }), responses: { 200: json(), 401: json({}, "Token inválido") } } },
    "/auth/google/redirect": { get: { tags: ["Identidade"], summary: "Gera URL de login Google (OAuth + PKCE)", responses: { 200: json({ type: "object", properties: { url: { type: "string" } } }) } } },
    "/auth/google/callback": { get: { tags: ["Identidade"], summary: "Retorno do OAuth Google", responses: { 200: json() } } },

    "/api/v1/internal/catalog-match": { post: { tags: ["Correspondência de catálogo"], summary: "Decide se anúncio corresponde a um produto", ...service, requestBody: body(), responses: { 200: json() } } },
    "/api/v1/internal/catalog-match-awin": { post: { tags: ["Correspondência de catálogo"], summary: "Correspondência Awin (somente leitura)", ...service, requestBody: body(), responses: { 200: json() } } },
    "/api/v1/internal/catalog-match-reviews": { post: { tags: ["Correspondência de catálogo"], summary: "Fila de revisão de correspondências", ...service, requestBody: body(), responses: { 200: json() } } },
    "/painel/correspondencias/{id}/aprovar": { post: { tags: ["Correspondência de catálogo"], summary: "Aprova correspondência pendente", ...panel("import.manage"), parameters: [path("id", "ID da decisão")], responses: { 200: json(), 302: redirect("Volta ao painel") } } },

    "/painel/entrar": { get: { tags: ["Painel · Login"], summary: "Tela de login do painel", responses: { 200: html, 302: redirect("Já logado → /painel") } } },
    "/painel/google": { get: { tags: ["Painel · Login"], summary: "Inicia login Google do painel", responses: { 302: redirect("Para o Google ou handoff") } } },
    "/api/auth/google/callback": { get: { tags: ["Painel · Login"], summary: "Retorno OAuth do painel (emite ticket)", responses: { 302: redirect("Para /painel/retorno?ticket=…") } } },
    "/painel/retorno": { get: { tags: ["Painel · Login"], summary: "Consome ticket e cria sessão do painel", parameters: [{ name: "ticket", in: "query", required: true, schema: { type: "string" } }], responses: { 302: redirect("Para /painel") } } },
    "/painel/sair": { post: { tags: ["Painel · Login"], summary: "Sai do painel e do site neste navegador", security: [{ adminSession: [] }], responses: { 302: redirect("Para /painel/entrar") } } },
    "/painel/sessao": { get: { tags: ["Painel · Login"], summary: "Confere se a sessão do painel continua ativa", security: [{ adminSession: [] }], responses: { 204: { description: "Sessão ativa" }, 401: { description: "Sessão encerrada" } } } },
    "/painel/seo/conectar": { get: { tags: ["Painel · Login"], summary: "Inicia conexão do Search Console", ...panel("users.manage"), responses: { 302: redirect("Para o Google") } } },
    "/api/admin/seo/oauth/callback": { get: { tags: ["Painel · Login"], summary: "Retorno OAuth do Search Console", responses: { 302: redirect("Para /painel/seo?search-console=<status>") } } },

    "/painel": { get: { tags: ["Painel · Páginas"], summary: "Início do painel", ...panel("qualquer funcionário"), responses: { 200: html } } },
    "/painel/produtos": { get: { tags: ["Painel · Páginas"], summary: "Lista de produtos", ...panel("products.view"), responses: { 200: html } } },
    "/painel/produtos/novo": { get: { tags: ["Painel · Páginas"], summary: "Novo produto", ...panel("products.create"), responses: { 200: html } } },
    "/painel/produtos/{id}": {
      parameters: [path("id", "ID do produto")],
      get: { tags: ["Painel · Páginas"], summary: "Editor de produto", ...panel("products.view"), responses: { 200: html } },
      put: { tags: ["Painel · Dados"], summary: "Salva produto (formulário legado)", ...panel("products.edit"), requestBody: body(), responses: { 200: json(), 302: redirect("Volta ao editor") } },
    },
    "/painel/{modulo}": { get: { tags: ["Painel · Páginas"], summary: "Módulo do painel", description: "Módulos: categorias, marcas, lojas, usuários, extensão, importação, preços, integrações, Awin, blog, stories, SEO, auditoria (cada um com sua permissão). Lista em `admin_pages.go`.", security: [{ adminSession: [] }], parameters: [path("modulo", "ID do módulo")], responses: { 200: html } } },
    "/painel/{tipo}/novo": { get: { tags: ["Painel · Páginas"], summary: "Novo artigo/story", ...panel("blog.manage"), parameters: [path("tipo", "blog ou stories")], responses: { 200: html } } },
    "/painel/{tipo}/{slug}/editar": { get: { tags: ["Painel · Páginas"], summary: "Editar artigo/story", ...panel("blog.manage"), parameters: [path("tipo", "blog ou stories"), path("slug", "Slug")], responses: { 200: html } } },
    "/painel/integracoes": { get: { tags: ["Painel · Páginas"], summary: "Integrações e fila de correspondências", ...panel("products.view"), responses: { 200: html } } },

    "/painel/referencias": { get: { tags: ["Painel · Dados"], summary: "Categorias, marcas e lojas", ...panel("qualquer funcionário"), responses: { 200: json() } } },
    "/painel/produto-dados/{id}": { get: { tags: ["Painel · Dados"], summary: "Dados de um produto", ...panel("products.view"), parameters: [path("id", "ID do produto")], responses: { 200: json() } } },
    "/painel/precos-dados": { get: { tags: ["Painel · Dados"], summary: "Dados para atualização de preços", ...panel("products.view"), responses: { 200: json() } } },
    "/painel/modulos/produtos": { get: { tags: ["Painel · Dados"], summary: "Listagem paginada de produtos", ...panel("products.view"), responses: { 200: json() } } },
    "/painel/servicos/{path}": {
      parameters: [path("path", "Caminho repassado para /api/admin/<path> do site")],
      get: { tags: ["Painel · Dados"], summary: "Proxy para a API admin do site", description: "Repassa GET/POST/PATCH/PUT/DELETE para `/api/admin/{path}` do site, com a sessão do painel. Ver API do site para cada rota.", security: [{ adminSession: [] }], responses: { 200: json() } },
      post: { tags: ["Painel · Dados"], summary: "Proxy (POST)", security: [{ adminSession: [] }], responses: { 200: json() } },
      patch: { tags: ["Painel · Dados"], summary: "Proxy (PATCH)", security: [{ adminSession: [] }], responses: { 200: json() } },
      put: { tags: ["Painel · Dados"], summary: "Proxy (PUT)", security: [{ adminSession: [] }], responses: { 200: json() } },
      delete: { tags: ["Painel · Dados"], summary: "Proxy (DELETE)", security: [{ adminSession: [] }], responses: { 200: json() } },
    },
  },
};
