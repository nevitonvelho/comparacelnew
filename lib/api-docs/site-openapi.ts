// OpenAPI description of the routes served from server/api (dispatched by
// frontend-astro/src/lib/api-router.ts). Keep it in sync when a route changes:
// tests/api-docs.test.mjs fails if a route file is missing from `paths`.

type Schema = Record<string, unknown>;
const json = (schema: Schema = { type: "object" }, description = "OK") => ({ description, content: { "application/json": { schema } } });
const body = (schema: Schema, required = true) => ({ required, content: { "application/json": { schema } } });
const obj = (properties: Record<string, Schema>, required: string[] = []) => ({ type: "object", properties, ...(required.length ? { required } : {}) });
const str = (description?: string, extra: Schema = {}) => ({ type: "string", ...(description ? { description } : {}), ...extra });
const int = (description?: string, extra: Schema = {}) => ({ type: "integer", ...(description ? { description } : {}), ...extra });
const bool = (description?: string) => ({ type: "boolean", ...(description ? { description } : {}) });
const arr = (items: Schema, extra: Schema = {}) => ({ type: "array", items, ...extra });
const q = (name: string, description: string, schema: Schema = { type: "string" }, required = false) => ({ name, in: "query", required, description, schema });
const idParam = { name: "id", in: "path", required: true, description: "ID (slug) do produto", schema: { type: "string", maxLength: 400 } };
const errors = (...codes: number[]) => Object.fromEntries(codes.map(code => [String(code), { $ref: `#/components/responses/E${code}` }]));
const slug = { type: "string", pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" };

const admin = (permission: string | null, extra: Record<string, unknown> = {}) => ({
  security: [{ session: [] }],
  "x-permission": permission ?? "qualquer funcionário/administrador",
  ...extra,
});
const perm = (permission: string | null) => `**Permissão:** \`${permission ?? "qualquer funcionário/administrador"}\``;
const cron = { security: [{ cronSecret: [] }] };

export const siteOpenApi = {
  openapi: "3.1.0",
  info: {
    title: "ComparaCel — API do site",
    version: "1.0.0",
    description: [
      "Rotas em `server/api/**/route.ts`, servidas pelo Astro em `/api/*`.",
      "",
      "**Autenticação**",
      "- `session`: cookie de sessão Google (o mesmo do site). Rotas de admin exigem conta funcionário/administrador com a permissão indicada.",
      "- Rotas que alteram dados exigem cabeçalho `Origin` igual ao do site (o navegador envia sozinho quando você usa *Try it out* aqui).",
      "- `cronSecret` / `cacheToken`: `Authorization: Bearer <segredo>` para tarefas agendadas.",
      "- `extensionKey`: chave gerada em `POST /api/admin/extension`, usada pela extensão coletora.",
      "",
      "Todas as respostas de erro seguem `{ \"error\": \"mensagem\" }`.",
    ].join("\n"),
  },
  servers: [{ url: "/", description: "Este servidor" }, { url: "https://comparacel.com.br", description: "Produção" }],
  tags: [
    { name: "Catálogo", description: "Leitura pública do catálogo" },
    { name: "Engajamento", description: "Visitas, métricas e reações" },
    { name: "Blog", description: "Leitura pública do blog" },
    { name: "Auth", description: "Sessão do usuário (Google)" },
    { name: "Dados", description: "Acesso a dados do cliente com política" },
    { name: "Extensão", description: "Extensão coletora de ofertas" },
    { name: "Admin · Sessão" }, { name: "Admin · Produtos" }, { name: "Admin · Importação" }, { name: "Admin · Awin" },
    { name: "Admin · Catálogo/Busca" }, { name: "Admin · Categorias e cadastros" }, { name: "Admin · Blog" },
    { name: "Admin · Stories" }, { name: "Admin · SEO" }, { name: "Admin · Usuários" },
    { name: "Cron / Interno", description: "Tarefas agendadas e chamadas entre serviços" },
  ],
  components: {
    securitySchemes: {
      session: { type: "apiKey", in: "cookie", name: "comparacel_backend_session", description: "Cookie de sessão emitido após login Google." },
      cronSecret: { type: "http", scheme: "bearer", description: "CRON_SECRET (mínimo 32 caracteres nas rotas Awin)." },
      cacheToken: { type: "http", scheme: "bearer", description: "ADMIN_CACHE_TOKEN (mínimo 40 caracteres)." },
      extensionKey: { type: "http", scheme: "bearer", description: "Chave da extensão gerada no painel." },
    },
    schemas: {
      Error: obj({ error: str(), retryAfterMs: int("Presente em respostas 429 com espera") }, ["error"]),
      ProductCard: obj({ id: str(), slug: str(), name: str(), brand: str(), category: str(), imageUrl: str(), price: { type: ["number", "null"] }, stores: int("Lojas distintas com oferta") }),
      PageIdentity: obj({ kind: str("Tipo de página", { enum: ["product", "comparison"] }), productIds: arr(str(), { minItems: 1, maxItems: 2 }) }, ["kind", "productIds"]),
      SeoPath: obj({ path: str("Caminho da página, ex.: /produto/<id> ou /comparar/<a>-vs-<b>") }, ["path"]),
    },
    responses: {
      E400: json({ $ref: "#/components/schemas/Error" }, "Pedido inválido"),
      E401: json({ $ref: "#/components/schemas/Error" }, "Não autenticado"),
      E403: json({ $ref: "#/components/schemas/Error" }, "Origem inválida ou sem permissão"),
      E404: json({ $ref: "#/components/schemas/Error" }, "Não encontrado"),
      E409: json({ $ref: "#/components/schemas/Error" }, "Conflito (dados mudaram desde a leitura)"),
      E413: json({ $ref: "#/components/schemas/Error" }, "Corpo grande demais"),
      E422: json({ $ref: "#/components/schemas/Error" }, "Fonte não confirmou os dados"),
      E429: json({ $ref: "#/components/schemas/Error" }, "Limite de uso atingido"),
      E502: json({ $ref: "#/components/schemas/Error" }, "Falha no serviço externo"),
      E503: json({ $ref: "#/components/schemas/Error" }, "Serviço indisponível"),
      E504: json({ $ref: "#/components/schemas/Error" }, "Tempo esgotado no serviço externo"),
    },
  },
  paths: {
    // ───────────── Público ─────────────
    "/api/catalog": {
      get: { tags: ["Catálogo"], summary: "Catálogo completo", description: "Todos os produtos. Servido por `frontend-astro/src/pages/api/catalog.ts`, que tem prioridade sobre `server/api/catalog`. CORS liberado (`*`).", responses: { 200: json(arr({ type: "object" })), ...errors(503) } },
    },
    "/api/catalog/list": {
      get: {
        tags: ["Catálogo"], summary: "Página do catálogo com facetas", description: "Uma página de cards + contagens de filtros (categoria/loja/marca etc.). Parâmetros interpretados por `parseListingQuery` em `lib/catalog-listing.ts`.",
        parameters: [q("categoria", "Slug da categoria", slug), q("q", "Busca textual"), q("loja", "Filtro de loja"), q("page", "Página", { type: "integer", minimum: 1 })],
        responses: { 200: json(), ...errors(400, 503) },
      },
    },
    "/api/catalog/search": {
      get: {
        tags: ["Catálogo"], summary: "Busca leve de produtos", description: "Usada no montador de comparação. Com `ids`, devolve os produtos pedidos; senão faz busca por `q` (mín. 2 caracteres).",
        parameters: [q("q", "Termo (até 120 caracteres)"), q("category", "Slug da categoria", slug), q("exclude", "ID a excluir dos resultados"), q("ids", "Até 2 IDs/slugs separados por vírgula"), q("limit", "1–20 (padrão 8)", { type: "integer", minimum: 1, maximum: 20, default: 8 })],
        responses: { 200: json(obj({ products: arr({ $ref: "#/components/schemas/ProductCard" }), total: int() })), ...errors(400, 503) },
      },
    },
    "/api/popular-comparisons": {
      get: {
        tags: ["Catálogo"], summary: "Ranking de comparações populares",
        parameters: [q("category", "Slug ou `todas`", { type: "string", default: "todas" }), q("period", "Período", { type: "string", enum: ["7d", "all"], default: "7d" }), q("page", "1–1000", { type: "integer", minimum: 1, maximum: 1000, default: 1 }), q("q", "Filtra por nome/marca")],
        responses: { 200: json(obj({ comparisons: arr({ type: "object" }), total: int(), page: int(), pageSize: int(), hasMore: bool(), periodDays: { type: ["integer", "null"] } })), ...errors(400, 503) },
      },
    },
    "/api/blog": {
      get: {
        tags: ["Blog"], summary: "Lista artigos ou lê um artigo",
        parameters: [q("slug", "Se informado, devolve o artigo e seus produtos")],
        responses: { 200: json({ oneOf: [obj({ posts: arr({ type: "object" }) }), obj({ post: { type: "object" }, products: arr({ type: "object" }) })] }), ...errors(400, 404, 503) },
      },
    },
    "/api/blog/products": {
      get: {
        tags: ["Blog"], summary: "Produtos citados nos artigos", description: "Ficha resumida e melhor oferta atual, usadas pelos blocos do WordPress.",
        parameters: [q("ids", "De 1 a 12 produtos, separados por vírgula")],
        responses: { 200: json(obj({ products: arr({ type: "object" }), comparePath: { type: "string", nullable: true, description: "Comparação, quando são dois produtos da mesma categoria" } })), ...errors(400, 503) },
      },
    },
    "/api/engagement": {
      post: {
        tags: ["Engajamento"], summary: "Registra visita e devolve contadores", description: "Exige `Origin` do site. Define o cookie assinado `comparacel_visitor`. Corpo até 4 KB.",
        requestBody: body({ $ref: "#/components/schemas/PageIdentity" }),
        responses: { 200: json(), ...errors(400, 403, 404, 503) },
      },
    },
    "/api/product-metrics": {
      post: {
        tags: ["Engajamento"], summary: "Métricas de produtos ativos", description: "Exige `Origin` do site. Somente produtos ativos são devolvidos.",
        requestBody: body(obj({ ids: arr(str(), { minItems: 1, maxItems: 24 }) }, ["ids"])),
        responses: { 200: json(obj({ products: { type: "object", additionalProperties: { type: "object" } } })), ...errors(400, 403, 503) },
      },
    },
    "/api/oferta": {
      get: {
        tags: ["Engajamento"], summary: "Redireciona para a oferta e registra o clique", description: "Usado por todos os botões \"Ver oferta\". A URL da loja vem do catálogo (nunca da query), o clique é gravado em `affiliateClicks/{eid}` e, com `META_PIXEL_ID` + `META_CAPI_ACCESS_TOKEN`, enviado à API de Conversões da Meta como `AffiliateClick` com o mesmo `event_id` do Pixel. Sem `eid` ou `ir=1`, a loja não é revelada: robôs declarados vão à página do produto e os demais recebem uma página de confirmação. `HEAD` não é registrado. Oferta indisponível leva à página do produto.",
        parameters: [q("p", "ID ou slug do produto", { type: "string", maxLength: 400 }, true), q("o", "ID da oferta", { type: "string", maxLength: 200 }, true), q("pos", "Posição do botão (`product_card`, `product_hero`…)"), q("pt", "Tipo de página de origem"), q("eid", "UUID do evento criado no navegador (deduplicação Pixel/servidor)", { type: "string", format: "uuid" }), q("ir", "`1` quando a página de confirmação já foi atravessada"), q("utm_source", "Origem da campanha"), q("utm_medium", "Mídia da campanha"), q("utm_campaign", "Campanha"), q("utm_content", "Conteúdo/anúncio"), q("utm_term", "Termo")],
        responses: { 200: { description: "Página de confirmação (HTML) para acesso sem clique confirmado" }, 302: { description: "Redireciona para a loja, a página do produto ou a home" } },
      },
    },
    "/api/reactions": {
      post: {
        tags: ["Engajamento"], summary: "Reage a um produto", description: "Exige sessão Google verificada e `Origin` do site.", security: [{ session: [] }],
        requestBody: body(obj({ kind: str(undefined, { enum: ["product"] }), productIds: arr(str(), { minItems: 1, maxItems: 1 }), reaction: str("Valor aceito por `validReaction` em lib/reaction-model.ts") }, ["kind", "productIds", "reaction"])),
        responses: { 200: json(), ...errors(400, 401, 403, 429, 503) },
      },
    },
    "/api/data": {
      post: {
        tags: ["Dados"], summary: "Leitura/gravação de dados do cliente", description: "Executa operações permitidas por `lib/client-data-policy.ts` (anônimo ou conta Google verificada). Exige `Origin` do site.",
        requestBody: body({ type: "object", description: "Operação conforme a política de dados do cliente" }),
        responses: { 200: json(), ...errors(400, 403, 503) },
      },
    },

    // ───────────── Auth ─────────────
    "/api/auth/session": {
      get: { tags: ["Auth"], summary: "Sessão atual", responses: { 200: json(), ...errors(503) } },
      post: { tags: ["Auth"], summary: "Inicia sessão com Firebase ID token", description: "Exige `Origin`. Corpo até 18 KB.", requestBody: body(obj({ idToken: str("Firebase ID token", { maxLength: 16000 }) }, ["idToken"])), responses: { 200: json(), ...errors(400, 403, 503) } },
      delete: { tags: ["Auth"], summary: "Encerra a sessão", description: "Exige `Origin`.", responses: { 200: json(), ...errors(403, 503) } },
    },
    "/api/auth/google": {
      get: { tags: ["Auth"], summary: "Redireciona para o login Google (OAuth + PKCE)", responses: { 302: { description: "Redireciona para accounts.google.com" }, ...errors(403, 503) } },
    },
    "/api/auth/google/callback": {
      get: { tags: ["Auth"], summary: "Retorno do OAuth Google", description: "Devolve HTML que avisa a janela de origem via `postMessage` e fecha o popup.", parameters: [q("code", "Código OAuth"), q("state", "State OAuth"), q("error", "Erro do provedor")], responses: { 200: { description: "HTML", content: { "text/html": {} } } } },
    },

    // ───────────── Extensão ─────────────
    "/api/extension/import": {
      get: {
        tags: ["Extensão"], summary: "Consultas da extensão", security: [{ extensionKey: [] }],
        description: "Comportamento definido pelo parâmetro presente (na ordem): `capabilities`, `shopeeAffiliate`, `maintenanceProduct`, `discovery`/`maintenance`, `queue`, `pageUrl`+`source`(+`name`), `q`. Sem parâmetros: lista categorias.",
        parameters: [q("capabilities", "Recursos suportados"), q("shopeeAffiliate", "Página do anúncio da Shopee; devolve `affiliateUrl` da API oficial ou nulo"), q("maintenanceProduct", "ID do produto para manutenção"), q("discovery", "Produtos ativos para descoberta"), q("maintenance", "Todos os produtos para manutenção"), q("queue", "Fila de atualização de preços"), q("pageUrl", "URL do anúncio (até 4500)"), q("source", "Loja", { type: "string", enum: ["amazon", "mercadolivre", "shopee", "magalu"] }), q("name", "Nome do anúncio (até 300)"), q("q", "Busca de produtos (até 300)")],
        responses: { 200: json(), ...errors(400, 401, 403, 503) },
      },
      post: {
        tags: ["Extensão"], summary: "Importa/atualiza produto a partir de captura", security: [{ extensionKey: [] }],
        description: "Campo `mode`: `import` (padrão), `price`, `full`, `offer`, `unavailable`, `lookup-listing`, `verify-offer`, `reuse-capture`, `maintenance-offer`, `maintenance-finalize`. Limite de 200 importações/hora por conta.",
        requestBody: body(obj({
          mode: str(undefined, { enum: ["import", "price", "full", "offer", "unavailable", "lookup-listing", "verify-offer", "reuse-capture", "maintenance-offer", "maintenance-finalize"] }),
          capture: { type: "object", description: "Captura validada por `validateProductCapture`" },
          productId: str(), category: str(), categoryConfirmed: bool(), affiliateUrl: str(undefined, { maxLength: 2000 }),
          automatic: bool(), batch: bool(), maintenance: bool(), runId: str(), isActive: bool(), storeId: str(), expectedIdentity: str(),
          source: str("Para lookup-listing", { enum: ["amazon", "mercadolivre", "shopee", "magalu"] }),
          entries: arr(obj({ pageUrl: str(), name: str() }), { maxItems: 60, description: "Para lookup-listing" }),
        })),
        responses: { 200: json(), ...errors(400, 401, 403, 404, 409, 429, 503) },
      },
    },

    // ───────────── Admin ─────────────
    "/api/admin/session": {
      get: { tags: ["Admin · Sessão"], summary: "Conta e permissões do usuário logado", description: perm(null), ...admin(null), responses: { 200: json(obj({ uid: str(), email: str(), access: obj({ role: str(undefined, { enum: ["user", "employee", "administrator"] }), owner: bool(), permissions: arr(str()) }) })), ...errors(401, 403) } },
    },
    "/api/admin/dashboard": {
      get: { tags: ["Admin · Sessão"], summary: "Dados do painel inicial", description: `${perm(null)}. Auditoria só com \`audit.view\`; contagem de usuários só para administradores.`, ...admin(null), responses: { 200: json(), ...errors(401, 403, 503) } },
    },
    "/api/admin/products": {
      get: { tags: ["Admin · Produtos"], summary: "Catálogo administrativo", description: `${perm(null)}. Lista de produtos vem vazia sem \`products.view\`.`, ...admin(null), responses: { 200: json(), ...errors(401, 403, 503) } },
      post: { tags: ["Admin · Produtos"], summary: "Cria produto", description: perm("products.create"), ...admin("products.create"), requestBody: body({ type: "object", description: "Produto (validado por saveAdminProduct)" }), responses: { 201: json(obj({ product: { type: "object" } })), ...errors(400, 401, 403, 409, 503) } },
    },
    "/api/admin/products/{id}": {
      parameters: [idParam],
      patch: { tags: ["Admin · Produtos"], summary: "Atualiza produto", description: `${perm("products.edit")}. \`id\` no corpo deve ser igual ao da URL.`, ...admin("products.edit"), requestBody: body({ type: "object", required: ["id"], properties: { id: str() } }), responses: { 200: json(obj({ product: { type: "object" } })), ...errors(400, 401, 403, 409, 503) } },
      delete: { tags: ["Admin · Produtos"], summary: "Exclui produto", description: perm("products.delete"), ...admin("products.delete"), requestBody: body(obj({ revision: int("Revisão esperada (adminRevision)") })), responses: { 200: json(obj({ product: { type: "object" } })), ...errors(400, 401, 403, 404, 409, 503) } },
    },
    "/api/admin/products/{id}/status": {
      parameters: [idParam],
      patch: { tags: ["Admin · Produtos"], summary: "Ativa/desativa produto", description: perm("products.edit"), ...admin("products.edit"), requestBody: body({ type: "object", description: "Ver setAdminProductActive (lib/admin-product-status.ts)" }), responses: { 200: json(obj({ product: { type: "object" } })), ...errors(400, 401, 403, 409, 503) } },
    },
    "/api/admin/products/{id}/price": {
      parameters: [idParam],
      post: { tags: ["Admin · Produtos"], summary: "Atualiza preço de uma oferta na fonte", description: `${perm("products.edit")}. Automático para Amazon e Mercado Livre; cache de 24 h no ML e intervalo global entre consultas.`, ...admin("products.edit"), requestBody: body(obj({ offerId: str() }, ["offerId"])), responses: { 200: json(obj({ changed: bool(), skipped: bool(), cached: bool(), blocked: bool(), attempts: int(), message: str() })), ...errors(400, 401, 403, 404, 429, 502, 503) } },
    },
    "/api/admin/products/reload-preview": {
      post: { tags: ["Admin · Produtos"], summary: "Recoleta dados da fonte (prévia, sem salvar)", description: perm("products.edit"), ...admin("products.edit"), requestBody: body(obj({ source: str(undefined, { enum: ["amazon", "mercadolivre"] }), line: str("Link do produto", { maxLength: 4500 }), downloadImages: bool() }, ["source", "line", "downloadImages"])), responses: { 200: json(obj({ collected: { type: "object" }, warnings: arr(str()) })), ...errors(400, 401, 403, 429, 503) } },
    },
    "/api/admin/upload": {
      post: { tags: ["Admin · Produtos"], summary: "Envia imagem", description: `${perm("products.edit")}. JPG, PNG ou WebP até 5 MB.`, ...admin("products.edit"), requestBody: { required: true, content: { "multipart/form-data": { schema: obj({ image: str(undefined, { format: "binary" }) }, ["image"]) } } }, responses: { 201: json(obj({ url: str() })), ...errors(400, 401, 403, 413, 503) } },
    },
    "/api/admin/import": {
      post: { tags: ["Admin · Importação"], summary: "Importa produto (Amazon/Mercado Livre)", description: `${perm("import.manage")}. Até 200 produtos/hora por conta.`, ...admin("import.manage"), requestBody: body(obj({ source: str(undefined, { enum: ["amazon", "mercadolivre"] }), line: str(undefined, { maxLength: 4500 }), category: { ...slug }, downloadImages: bool(), capture: { type: "object", description: "Captura opcional vinda da extensão" } }, ["source", "line", "category", "downloadImages"])), responses: { 200: json(), ...errors(400, 401, 403, 422, 429, 503) } },
    },
    "/api/admin/extension": {
      post: { tags: ["Admin · Importação"], summary: "Gera chave da extensão", description: perm("import.manage"), ...admin("import.manage"), responses: { 200: json(), ...errors(401, 403, 503) } },
      delete: { tags: ["Admin · Importação"], summary: "Revoga chave da extensão", description: perm("import.manage"), ...admin("import.manage"), responses: { 200: json(obj({ revoked: bool() })), ...errors(401, 403, 503) } },
    },
    "/api/admin/awin": {
      get: { tags: ["Admin · Awin"], summary: "Programas Awin aprovados", description: perm("import.manage"), ...admin("import.manage"), responses: { 200: json(obj({ configured: bool(), publisherId: { type: ["string", "null"] }, programmes: arr({ type: "object" }) })), ...errors(401, 403, 503) } },
      post: { tags: ["Admin · Awin"], summary: "Gera link / conecta loja / salva oferta", description: `${perm("import.manage")}. \`store\` exige também \`stores.manage\`; \`offer\` exige \`products.edit\`.`, ...admin("import.manage"), requestBody: body(obj({ action: str(undefined, { enum: ["link", "store", "offer"] }), advertiserId: { type: ["integer", "string"] }, destinationUrl: str("Para `link`") }, ["action", "advertiserId"])), responses: { 200: json(), ...errors(400, 401, 403, 503) } },
    },
    "/api/admin/awin/feed": {
      get: {
        tags: ["Admin · Awin"], summary: "Feeds Awin e seus produtos", description: `${perm("import.manage")}. Sem \`feedId\`: lista feeds. Com \`feedId\`: 20 produtos por página com sugestões. \`match=exact\`: correspondências exatas assinadas. \`audit=duplicates\`: grupos duplicados no catálogo.`, ...admin("import.manage"),
        parameters: [q("feedId", "ID do feed"), q("page", "1–10000", { type: "integer", minimum: 1, maximum: 10000 }), q("q", "Busca (até 200)"), q("match", "Modo", { type: "string", enum: ["exact"] }), q("audit", "Auditoria", { type: "string", enum: ["duplicates"] })],
        responses: { 200: json(), ...errors(400, 401, 403, 503) },
      },
      post: {
        tags: ["Admin · Awin"], summary: "Importa do feed (rascunho, oferta, lote, RAG)", description: `${perm("import.manage")} + \`products.create\` (draft), \`products.edit\` (offer/bulk) ou \`products.view\` (rag).`, ...admin("import.manage"),
        requestBody: body(obj({ action: str(undefined, { enum: ["draft", "offer", "bulk", "rag"] }), feedId: str(), advertiserId: { type: ["integer", "string"] }, feedProductId: str(), feedVersion: str(), expectedPrice: { type: "number" }, productId: str(), revision: int(), feedProductIds: arr(str(), { maxItems: 20, description: "Para rag" }), matches: arr(str(), { maxItems: 50, description: "Tokens de `match=exact` (bulk)" }), confirmed: bool() }, ["action", "feedId", "advertiserId"])),
        responses: { 200: json(), ...errors(400, 401, 403, 404, 409, 429, 503) },
      },
    },
    "/api/admin/catalog-search": {
      get: { tags: ["Admin · Catálogo/Busca"], summary: "Estado do índice OpenSearch", description: perm("products.view"), ...admin("products.view"), responses: { 200: json(obj({ configured: bool(), ready: bool(), indexed: int() })), ...errors(401, 403) } },
      post: {
        tags: ["Admin · Catálogo/Busca"], summary: "Operações de identidade/duplicatas", description: `${perm("products.view")}. \`rebuild\`/\`sync\` exigem administrador; \`merge\` exige \`products.edit\` + \`products.delete\`.`, ...admin("products.view"),
        requestBody: body(obj({ action: str(undefined, { enum: ["candidates", "preview", "batch", "merge", "rebuild", "sync"] }), productId: str(), targetId: str(), productIds: arr(str()) }, ["action"])),
        responses: { 200: json(), ...errors(400, 401, 403, 404, 409, 503) },
      },
    },
    "/api/admin/categories": {
      post: {
        tags: ["Admin · Categorias e cadastros"], summary: "Cria categoria ou ordena a home", description: `${perm("categories.manage")}. Com \`name\`: cria. Sem \`name\`: salva ordem/visibilidade e \`homeLimit\`.`, ...admin("categories.manage"),
        requestBody: body({ oneOf: [obj({ name: str(undefined, { maxLength: 120 }), slug: { ...slug, maxLength: 140 } }, ["name"]), obj({ homeLimit: int(undefined, { minimum: 0, maximum: 100 }), categories: arr(obj({ id: str(), showOnHome: bool(), order: int(undefined, { minimum: 0, maximum: 999 }), representativeProductId: str(), seoTitle: str(undefined, { maxLength: 70 }), seoDescription: str(undefined, { maxLength: 160 }) }, ["id", "showOnHome", "order"]), { maxItems: 100 }) }, ["homeLimit", "categories"])] }),
        responses: { 200: json(obj({ saved: bool() })), ...errors(400, 401, 403, 409, 503) },
      },
    },
    "/api/admin/references": {
      post: { tags: ["Admin · Categorias e cadastros"], summary: "Cadastra marca ou loja", description: "**Permissão:** `brands.manage` (kind=brands) ou `stores.manage`", ...admin("brands.manage | stores.manage"), requestBody: body(obj({ kind: str(undefined, { enum: ["brands", "stores"] }), name: str(), website: str() }, ["kind", "name"])), responses: { 201: json(obj({ item: { type: "object" } })), ...errors(400, 401, 403, 409, 503) } },
    },
    "/api/admin/blog": {
      get: { tags: ["Admin · Blog"], summary: "Lista artigos (inclui rascunhos)", description: perm("blog.manage"), ...admin("blog.manage"), responses: { 200: json(obj({ posts: arr({ type: "object" }) })), ...errors(401, 403) } },
      post: { tags: ["Admin · Blog"], summary: "Salva artigo", description: perm("blog.manage"), ...admin("blog.manage"), requestBody: body({ type: "object", description: "Artigo (validado por saveBlogPost)" }), responses: { 200: json(obj({ post: { type: "object" } })), ...errors(400, 401, 403, 409) } },
    },
    "/api/admin/blog/generate": {
      post: { tags: ["Admin · Blog"], summary: "Interpreta CSV de palavras-chave", description: `${perm("blog.manage")}. Não gera texto: outras ações respondem 410.`, ...admin("blog.manage"), requestBody: body(obj({ action: str(undefined, { enum: ["import-keywords"] }), keywordCsv: str() })), responses: { 200: json(), ...errors(400, 401, 403) } },
    },
    "/api/admin/blog/image": {
      post: { tags: ["Admin · Blog"], summary: "Gera capa com IA", description: `${perm("blog.manage")}. 1 a cada 15 s, 30/dia.`, ...admin("blog.manage"), requestBody: body(obj({ title: str(undefined, { maxLength: 180 }), topic: str(undefined, { maxLength: 1000 }), imageBrief: str(undefined, { maxLength: 400 }), format: str(undefined, { enum: ["story", "story-poster"] }), productIds: arr(str(), { maxItems: 8 }), coverProductId: str() }, ["title", "topic"])), responses: { 201: json(obj({ url: str(), model: str(), referenceProduct: { type: "object" } })), ...errors(400, 401, 403, 429, 502, 503, 504) } },
    },
    "/api/admin/blog/products": {
      post: { tags: ["Admin · Blog"], summary: "Busca produtos para artigos", description: `${perm("blog.manage")}. \`action=categories\`, \`action=browse\`, \`productIds\` ou busca por \`topic\`/\`keyword\`.`, ...admin("blog.manage"), requestBody: body(obj({ action: str(undefined, { enum: ["categories", "browse"] }), category: str(), query: str(undefined, { maxLength: 120 }), productIds: arr(str(), { maxItems: 8 }), topic: str(undefined, { maxLength: 1000 }), keyword: str(undefined, { maxLength: 120 }) })), responses: { 200: json(), ...errors(400, 401, 403) } },
    },
    "/api/admin/stories": {
      get: { tags: ["Admin · Stories"], summary: "Lista stories", description: perm("blog.manage"), ...admin("blog.manage"), responses: { 200: json(obj({ stories: arr({ type: "object" }) })), ...errors(401, 403) } },
      post: { tags: ["Admin · Stories"], summary: "Salva story", description: perm("blog.manage"), ...admin("blog.manage"), requestBody: body({ type: "object" }), responses: { 200: json(obj({ story: { type: "object" } })), ...errors(400, 401, 403) } },
    },
    "/api/admin/stories/generate": {
      post: { tags: ["Admin · Stories"], summary: "Gera story a partir de artigo", description: `${perm("blog.manage")}. 1 a cada 30 s, 50/dia.`, ...admin("blog.manage"), requestBody: body(obj({ articleSlug: str() }, ["articleSlug"])), responses: { 200: json(), ...errors(400, 401, 403, 429) } },
    },
    "/api/admin/stories/poster": {
      post: { tags: ["Admin · Stories"], summary: "Prepara pôster da story", description: perm("blog.manage"), ...admin("blog.manage"), requestBody: body(obj({ imageUrl: str(undefined, { maxLength: 2000 }) }, ["imageUrl"])), responses: { 200: json(obj({ posterUrl: str() })), ...errors(400, 401, 403) } },
    },
    "/api/admin/seo": {
      get: { tags: ["Admin · SEO"], summary: "Relatório SEO de todas as páginas", description: perm("seo.manage"), ...admin("seo.manage"), responses: { 200: json(), ...errors(401, 403, 503) } },
      post: { tags: ["Admin · SEO"], summary: "Sincroniza dados do Search Console", description: perm("seo.manage"), ...admin("seo.manage"), responses: { 200: json(obj({ fetchedAt: str() })), ...errors(401, 403, 429, 503) } },
    },
    "/api/admin/seo/page": {
      get: { tags: ["Admin · SEO"], summary: "Detalhe SEO de uma página", description: perm("seo.manage"), ...admin("seo.manage"), parameters: [q("path", "Caminho da página", { type: "string" }, true), q("compact", "`1` para omitir buscas e histórico", { type: "string", enum: ["1"] })], responses: { 200: json(obj({ page: { type: "object" }, queries: arr({ type: "object" }), history: arr({ type: "object" }), queryWarning: str() })), ...errors(400, 401, 403, 404) } },
      patch: { tags: ["Admin · SEO"], summary: "Salva campos SEO", description: perm("seo.manage"), ...admin("seo.manage"), requestBody: body(obj({ path: str(), fingerprint: str(), fields: { type: "object" } }, ["path", "fingerprint", "fields"])), responses: { 200: json(), ...errors(400, 401, 403, 409) } },
    },
    "/api/admin/seo/audit": {
      post: { tags: ["Admin · SEO"], summary: "Audita o HTML publicado", description: perm("seo.manage"), ...admin("seo.manage"), requestBody: body({ $ref: "#/components/schemas/SeoPath" }), responses: { 200: json(), ...errors(400, 401, 403, 404) } },
    },
    "/api/admin/seo/generate": {
      post: { tags: ["Admin · SEO"], summary: "Gera sugestão SEO com IA (sem salvar)", description: perm("seo.manage"), ...admin("seo.manage"), requestBody: body(obj({ path: str(), fingerprint: str() }, ["path", "fingerprint"])), responses: { 200: json(), ...errors(400, 401, 403, 409, 429, 503) } },
    },
    "/api/admin/seo/optimize": {
      post: { tags: ["Admin · SEO"], summary: "Gera e aplica otimização SEO", description: perm("seo.manage"), ...admin("seo.manage"), requestBody: body(obj({ path: str(), fingerprint: str() }, ["path", "fingerprint"])), responses: { 200: json(), ...errors(400, 401, 403, 409, 429, 502, 503) } },
    },
    "/api/admin/specs-ai": {
      post: { tags: ["Admin · Produtos"], summary: "Completa fichas técnicas com OpenAI", description: perm("products.edit") + ". `candidates` lista produtos com poucas especificações preenchidas; `suggest` pesquisa a ficha na web e devolve a ficha mesclada (só acrescenta ou preenche valores vazios). Não grava: o salvamento usa PATCH do produto.", ...admin("products.edit"), requestBody: body(obj({ action: str(undefined, { enum: ["candidates", "suggest"] }), id: str(), specs: arr({ type: "object" }), category: str(), status: str(undefined, { enum: ["active", "all"] }), maxSpecs: int(), limit: int() }, ["action"])), responses: { 200: json(), ...errors(400, 401, 403, 404, 409, 429, 502, 503, 504) } },
    },
    "/api/admin/seo/oauth": {
      post: { tags: ["Admin · SEO"], summary: "Inicia conexão com Search Console", description: "**Permissão:** administrador. Devolve a URL de consentimento e define cookie de state.", ...admin("administrador"), responses: { 200: json(obj({ url: str() })), ...errors(401, 403, 503) } },
      delete: { tags: ["Admin · SEO"], summary: "Desconecta Search Console", description: "**Permissão:** administrador", ...admin("administrador"), responses: { 200: json(obj({ disconnected: bool() })), ...errors(401, 403) } },
    },
    "/api/admin/seo/oauth/callback": {
      get: { tags: ["Admin · SEO"], summary: "Retorno do OAuth do Search Console", description: "Valida o cookie de state e redireciona para `/admin?secao=seo&search-console=<status>`.", parameters: [q("code", "Código OAuth"), q("state", "State"), q("error", "Erro do provedor")], responses: { 302: { description: "Redireciona ao painel" } } },
    },
    "/api/admin/users": {
      get: { tags: ["Admin · Usuários"], summary: "Lista usuários e acessos", description: "**Permissão:** administrador", ...admin("administrador"), responses: { 200: json(obj({ users: arr({ type: "object" }) })), ...errors(401, 403) } },
      patch: { tags: ["Admin · Usuários"], summary: "Altera perfil de acesso", description: "**Permissão:** administrador", ...admin("administrador"), requestBody: body(obj({ uid: str(), role: str(undefined, { enum: ["user", "employee", "administrator"] }), permissions: arr(str()) }, ["uid", "role", "permissions"])), responses: { 200: json(obj({ saved: bool() })), ...errors(400, 401, 403) } },
    },
    "/api/admin/docs": {
      get: { tags: ["Admin · Sessão"], summary: "Esta documentação (Swagger UI)", description: "Somente a conta dona (ADMIN_EMAILS).", ...admin("dono"), responses: { 200: { description: "HTML", content: { "text/html": {} } }, ...errors(401, 403, 404) } },
    },
    "/api/admin/docs/openapi": {
      get: { tags: ["Admin · Sessão"], summary: "Especificações OpenAPI em JSON", description: "Somente a conta dona. `spec=site` (padrão) ou `spec=backend`.", ...admin("dono"), parameters: [q("spec", "Qual especificação", { type: "string", enum: ["site", "backend"], default: "site" })], responses: { 200: json(), ...errors(401, 403, 404) } },
    },

    // ───────────── Cron / interno ─────────────
    "/api/cron/awin": {
      post: { tags: ["Cron / Interno"], summary: "Sincroniza ofertas Awin", ...cron, parameters: [q("invalidate", "`1` força invalidar o cache do catálogo", { type: "string", enum: ["1"] })], responses: { 200: json(), ...errors(401, 503) } },
    },
    "/api/cron/awin-import": {
      post: { tags: ["Cron / Interno"], summary: "Importa catálogo dos feeds Awin vinculados", description: "Requer AWIN_IMPORT_ACTOR_UID configurado.", ...cron, parameters: [q("advertiser", "Filtra por anunciante", { type: "integer" }), q("perFeed", "1–50 (padrão 25)", { type: "integer", minimum: 1, maximum: 50, default: 25 })], responses: { 200: json(), ...errors(401, 503) } },
    },
    "/api/cron/catalog-search": {
      post: { tags: ["Cron / Interno"], summary: "Processa fila do índice de busca", ...cron, responses: { 200: json(), ...errors(401, 503) } },
    },
    "/api/cron/cleanup-unavailable-offers": {
      get: { tags: ["Cron / Interno"], summary: "Remove ofertas indisponíveis há muito tempo", ...cron, responses: { 200: json(obj({ ok: bool(), productsChanged: int() })), 401: { $ref: "#/components/responses/E401" }, 500: json({ $ref: "#/components/schemas/Error" }, "Falha") } },
    },
    "/api/internal/catalog-cache": {
      post: { tags: ["Cron / Interno"], summary: "Invalida o cache do catálogo", security: [{ cacheToken: [] }], responses: { 200: json(obj({ updated: bool() })), ...errors(401) } },
    },
  },
};

