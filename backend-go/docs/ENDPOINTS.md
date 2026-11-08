# API Go em paralelo

Inventário do Laravel: `reports/migration/laravel-routes.json` na raiz. Esta lista
descreve o código Go atual, não declara equivalência completa nem autoriza corte.

| Método e rota | Contrato / proteção |
| --- | --- |
| GET `/`, `/up`, `/healthz` | Processo disponível; não certifica migração |
| GET `/readyz` | PostgreSQL, Redis e conjunto/checksums exatos das migrations; `migration_complete:false` |
| POST `/api/v1/internal/get` | `{paths,fields?}` → `{documents}`; preserva ordem, ausentes e hashes |
| POST `/api/v1/internal/query` | Query documental Firestore compatível → documentos e versão da consulta |
| POST `/api/v1/internal/count` | Mesmos filtros e limite → `{count}` |
| POST `/api/v1/internal/commit` | `{writes,checks?}` → `{committed:true}`; lote/checks/projeções/outbox atômicos |
| POST `/api/v1/internal/auth-users` | UID ou paginação de até 1.000 contas; campos compatíveis com UserIdentity |
| POST `/api/v1/internal/images` | Nomes de objetos → mapa de URLs por hash |
| POST `/api/v1/internal/upload` | Upload codificado compatível; valida imagem, tamanho e hash |
| POST `/api/v1/internal/catalog-match` | Captura/destino/finalidade; decisão conservadora e revisão persistida |
| POST `/api/v1/internal/catalog-match-awin` | Comparação Awin em lote, somente leitura |
| POST `/api/v1/internal/catalog-match-reviews` | Revisões pendentes, paginação Laravel |
| GET `/api/v1/internal/metrics` | Contadores HTTP, duração acumulada, heap, goroutines e pool |
| GET `/api/v1/media/:hash` | Bytes originais e cache público imutável para os objetos permitidos |
| GET `/auth/session` | Perfil público e CSRF; cookie/sessão Laravel, inclusive armazenamento criptografado |
| DELETE `/auth/session` | Logout com rotação e CAS; CSRF obrigatório |
| POST `/auth/google` | Token Firebase/Google verificado; CSRF, limites e vínculo UID/subject |
| GET `/auth/google/redirect` | URL OAuth com state/PKCE e início persistido |
| GET `/auth/google/callback` | Consome state antes de trocar código; perfil JSON |
| GET `/auth/identity` | Conta completa da sessão; token interno obrigatório |
| GET/POST/PATCH/PUT/DELETE `/painel/servicos/*path` | Sessão, permissões e CSRF; gateway para o serviço TypeScript existente |

Todas as rotas `/api/v1/internal` exigem `Authorization: Bearer` com o token
privado, incluindo leitura. `catalog-match` reproduz o 403 da autorização Laravel;
as demais rotas internas usam 401. Não publicar esse token no navegador.
`WRITES_ENABLED=false` bloqueia commits, upload e mutações/autenticação com
gravação. A consulta de identidade continua disponível sem criar sessão nova.

Sessões precisam da chave AES do ambiente correspondente, cookie/domínio e
`SESSION_ENCRYPT` iguais aos do Laravel. Chaves anteriores são aceitas na leitura.
Nenhuma conta é consolidada por e-mail. `identity-audit` deve passar sem colisões.

O gateway aceita apenas os caminhos do `ModuleApi` original, restringe destino a
HTTP em `127.0.0.1`, não segue redirects e encaminha somente os dois cookies
permitidos. O token `ADMIN_SERVICE_TOKEN` tem pelo menos 40 bytes. O serviço
TypeScript continua responsável pelas regras de edição/importação existentes;
não se trata de uma reimplementação dessas regras em Go. Sua configuração
`LARAVEL_BACKEND_URL` deve apontar ao Go **apenas no clone de teste** durante os
ensaios. Manter a variável com o nome original preserva os contratos atuais.

O auxiliar Python/RapidFuzz existente continua no processo de matching, com
timeout, limite de saída e concorrência limitada. O enum legado `php_fallback`
é mantido no JSON por compatibilidade; esse fallback é executado em Go.

As telas do painel, handoff de login administrativo, callbacks HTML e callback
SEO ainda não estão publicados pelo Go. Não direcionar o domínio administrativo
à API nova enquanto esses fluxos não tiverem paridade e testes completos.
