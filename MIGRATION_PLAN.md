# Migração Comparacel: Laravel/MySQL → Go/PostgreSQL

Estado: **concluída em produção**. O Laravel foi retirado do servidor em 01/11/2026 e o atendimento passou ao Go; o registro da operação está em `reports/migration/laravel-removal-20261101.json`. O frontend público também deixou de ser Next.js e hoje é o Astro em `frontend-astro`.

O que a remoção cobriu, conforme o registro: `/var/www/comparacel-api` ausente ao final, nenhuma referência legada ativa, pool PHP-FPM do painel, timers de backup e o serviço de integrações antigos retirados, e verificações de produção aprovadas depois da troca, com 8.402 produtos, 3 contas e 9.318 objetos de mídia. As bases MySQL não foram alteradas e o PHP e o MySQL compartilhados foram preservados — a remoção foi do atendimento, não dos dados.

Limites que permanecem: a validação de ingresso em `reports/migration/go-ingress-post-laravel-removal.json` usou upstreams de fixture, sem TLS de produção nem aprovação de OAuth, e declara `productionModified: false`. O overlay `deploy/laravel-admin`, o `backend-go/tests/reference.php` e as suítes diferenciais que os invocavam foram removidos em 08/11/2026: com a versão Go estável em produção, o oráculo PHP deixou de ser mantido. A consequência precisa ser registrada — **não existe mais verificação automática de que o Go reproduz a semântica original** (hashes `wire.version`, identidade de produto, comparação Awin). O overlay continua recuperável pelo histórico do Git, no commit anterior a essa remoção. Os nomes `lib/laravel-*.ts`, `LARAVEL_BACKEND_URL` e `LARAVEL_API_TOKEN` seguem como legado e endereçam o backend Go.

As seções abaixo preservam o diagnóstico, o inventário e os critérios como registro da migração.

## 1. Diagnóstico fundamentado

Fontes examinadas: aplicação em `../backcomparacel` (`app`, `routes`, migrations, configurações e testes), overlay implantável `deploy/laravel-admin`, adaptadores em `lib/laravel-*`, rotas `app/api`, worker `services/admin-integrations` e timers em `deploy/hetzner`. Inventário reproduzível: `reports/migration/source-inventory.json` e `reports/migration/laravel-routes.json`. Não foram lidas/exportadas credenciais nem consultado o MySQL de produção nesta auditoria.

O `route:list --json --except-vendor` local contém **42 definições** (incluindo rotas com parâmetros/múltiplos métodos); não são 42 endpoints concretos. O overlay publicado acrescenta `POST /api/v1/internal/catalog-match-awin`, ausente da cópia local Laravel. Há **47 arquivos de rotas Next.js**, que não devem ser confundidos com rotas Laravel. O health `/up` é registrado pelo framework em `bootstrap/app.php`.

O backend é Laravel 13/PHP 8.5 com MySQL; apenas `User` é um model Eloquent de domínio. Não existe um model `Product` nem uma tabela relacional independente de ofertas. O catálogo usa documentos tipados herdados de Firestore, preservados em `firebase_documents.payload`; tabelas como `products`, `brands`, `stores` são projeções desses documentos. Ofertas, especificações, aliases, agrupamentos e parte dos dados de afiliados estão nos JSONs. Coleções como blog, SEO, stories, filas, tokens e fontes de importação não têm necessariamente uma projeção própria. Portanto, migrar apenas as tabelas mais visíveis causa perda funcional.

`app/Support/DocumentStore.php` define o principal contrato: `get`, `query`, `count`, `commit`; filtros, projeção de campos, cursor pelo ID e checks otimistas de documentos/consultas. Toda gravação adquire `GET_LOCK('comparacel_documents', 10)` global. Isso limita concorrência de escrita, mas removê-lo sem preservar os checks permite duplicação e perda de atualizações. Queries ordenam campos como texto binário, inclusive números; mudar silenciosamente para ordem numérica quebra resultados/cursors. Há semânticas legadas pouco intuitivas (por exemplo comparação com null), que precisam de teste antes de qualquer mudança autorizada.

`wire.version` é SHA256 do **texto original** de `payload`; a versão de consulta é SHA256 de um JSON de pares caminho/versão com a serialização PHP. JSONB reordena chaves e altera espaços. Só migrar semanticamente o JSON quebra versões, transações e tokens. Preservar bytes originais separadamente é obrigatório na camada compatível.

O Next faz SSR/ISR com Data Cache, chama a API privada com token e `no-store`, adapta os documentos e mantém regras de autorização e negócio. Ele lê produtos em páginas de 50/100 e, em alguns fluxos, percorre todo o catálogo. Go não resolve sozinho o custo de serializar milhões de fichas no frontend; esse redesenho posterior precisa de contratos paginados e medição, preservando HTML/canonical. Nesta migração nenhuma URL, slug, metadata, JSON-LD ou estratégia de renderização é alterada.

## 2. Inventário de funcionalidades e destino

| Origem real | Funcionalidade | Destino / validação necessária |
| --- | --- | --- |
| `DataController::internal`, `DocumentStore` | `/api/v1/internal/get`, `query`, `count`, `commit` | Go `documents`; JSON e hashes compatíveis, autorização de serviço, validação, checks atômicos, rollback, criação concorrente, projeções consistentes |
| `DataController::imageMap`, `upload`, `media` | Mapa de imagens, upload base64 validado, mídia imutável por hash | Go `media`; mesmos hashes/URLs, MIME e limites, deduplicação e resolução segura de caminhos; copiar arquivos com checksum antes de tráfego |
| `InternalAuthController::users`, `UserIdentity` | `/api/v1/internal/auth-users`, envelope compatível Firebase, paginação 1000+1 | Go `identity`; manter UID, provider Google, claims, datas, desativação e formato de pageToken |
| `InternalAuthController::session` | `/auth/identity`, token interno + cookie de usuário | Go `auth`; token de serviço não substitui sessão; cache proibido; teste com sessão anônima, desativada e válida |
| `GoogleSessionController` | GET/DELETE `/auth/session`, POST `/auth/google` | Go `auth`; Firebase ID token RS256, certificados rotacionáveis, issuer/aud/exp/auth_time/email/provedor, CSRF e regeneração de sessão |
| `GoogleOAuthController`, `GoogleAccountLinker` | `/auth/google/redirect`, `/auth/google/callback` | Go `auth`; OAuth state/PKCE, expiração de 10 min, uso único, email verificado, nunca consolidar por email, preservar google_subject e UID |
| `Admin/SessionController`, `LoginHandoff` | `/painel/entrar`, `/painel/google`, `/painel/retorno`, `/painel/sair`, `/api/auth/google/callback` | Go `admin/auth`; ticket 90 s com nonce/origem/consumo atômico, contextos de login separados, cookies e redirects compatíveis |
| `AdminAccess` suporte/middleware | Permissões, owner allowlist, administrador/funcionário/usuário | Go `authorization`; claims e identidade verificada; funcionário não administra usuários; conferir matriz de permissões do Next e do Laravel |
| `AdminResponseHeaders` | Painel noindex, CSP, frame-ancestors, nosniff e no-store | Go middleware; preservar exceções de cache de fontes/imagens |
| `Admin/DashboardController`, `CatalogRepository` | Dashboard, ranking e contagens | Go `admin/catalog`; queries agregadas e em lote, sem N+1 de usuários/ranking |
| `Admin/ProductController`, `ProductRequest` | Listagem, busca, edição, preços, referências, lookup paginado | Go `admin/catalog`; preservar paths, JSON, validação/revisão e funcionalidades da interface; converter Blade quando a paridade de dados estiver pronta |
| `Admin/ModuleController`, views/assets | Módulos categorias, marcas, lojas, usuários, extensão, importação, preços, integrações, Awin, blog, stories, SEO, auditoria | Go `admin` com templates HTML e assets existentes; não remover Blade/Laravel enquanto houver tela essencial sem equivalente |
| `Admin/ServiceController`, `ModuleApi` | Proxy autenticado `/painel/servicos/{path}` para worker Node local | Fronteira transitória explícita; Go substitui o gateway com allowlist, timeout, cookie/CSRF e sessão. Portar regras do worker por módulo antes de sua retirada; proxy não equivale a módulo migrado |
| `Admin/DomainController` | `/painel/seo/conectar`, callback Search Console | Go preserva contexto/cookie/retorno; tokens SEO e criptografia do serviço TS não podem ser reemitidos ou descartados |
| `ProductIdentity`, `ProductComparator`, `ProductFamily`, `PythonMatcher` | Identidade, GTIN, variantes e apoio visual/RapidFuzz | Go `matching`, fixtures diferenciais de PHP e Python. `pg_trgm` só recupera candidatos; similaridade nunca confirma variante |
| `MatchingRepository`, `ProductMatchingService`, `CandidateSearch` | `/api/v1/internal/catalog-match`, decisões, revisão, chaves e busca OpenSearch/fallback | Go `matching/search`; preservar estado pending, falha conservadora, propriedade de anúncio, margem/limiar e auditoria; manter OpenSearch durante transição, sem reindexação destrutiva |
| Overlay `AwinIdentity`, `CatalogMatchController::awin` | `/api/v1/internal/catalog-match-awin`, somente leitura | Go `matching/awin`; mesmas restrições de GTIN, cor/RAM/armazenamento/voltagem/geração, revisão e ausência de gravação |
| `CatalogMatchController::reviews`, `Admin/CatalogMatchReviewController` | Listagem da fila e `/painel/correspondencias/{id}/aprovar` | Go `matching/reviews`; confirmação/role, checks de documento, conflitos não anuláveis e associação preservada |
| `ImportFirebase`, `VerifyFirebase`, `FirebaseArchive`, `FirebaseImporter`, `FirebaseValueDecoder` | Importação histórica e verificação de arquivo tipado, contas e mídia | Go `firebase-archive`: checksums, importação em schema vazio, transação, versões compatíveis, contas, projeções e mídia. Arquivo local de 8.290 documentos importado/verificado; capacidade separada do snapshot MySQL atual |
| `LinkGoogleIdentities` | `auth:link-google-identities`, dry run/aplicação e verificação completa | Comando Go auditável; conflito de subject/UID bloqueia lote, não resolver por email |
| `SyncCatalogMatchingIndex` | `catalog:matching-index --chunk` | Comando Go de projeção em lotes, preservando dados canônicos |
| `routes/console.php` | Comando demonstrativo `inspire` | Sem regra de negócio; não é worker de importação |

Não foram encontrados Jobs Laravel específicos implementando coletores, schedulers de negócio em `routes/console.php` ou webhooks de lojas registrados. Existem as tabelas padrão `jobs`, `job_batches`, `failed_jobs`; isso não prova que haja tarefas Laravel ativas. A agenda real encontrada são os timers externos e endpoints cron Next.

### Integrações fora do Laravel que também fazem parte da migração

| Código | Regra a preservar / destino |
| --- | --- |
| `lib/admin-import-amazon.ts`, `admin-import-parser.ts`, `admin-import-fetch.ts`, extensão collector | Coleta Amazon e limites/URLs, afiliado SiteStripe, ASIN, especificações, imagens; manter coleta no navegador quando já ocorre ali; Go recebe capturas validadas e processa jobs idempotentes, sem alterar regras de scraping |
| Coletores Mercado Livre, Magalu, Shopee e KaBuM em `lib`, `extensions/comparacel-collector` | Preservar parsing, proveniência, variante e verificações atuais; não prometer integração oficial de API onde existe scraping |
| `lib/awin.ts`, `awin-feed*.ts`, `awin-model.ts`, `awin-identity.ts`, `awin-sync.ts` | Programas aprovados, domínios permitidos, conta/advertiser, links oficiais, feed recente, estoque desconhecido, locks/cursors, preço em centavos, confirmação/revisão e novas fichas como rascunho |
| `lib/admin-import-store.ts`, `admin-store.ts`, `offer-identity.ts`, `product-family.ts` | Criação/atualização, revisão transacional, IDs de oferta, histórico, curadoria e não transferir anúncio de outra ficha |
| `lib/catalog-search*.ts`, `lib/opensearch.ts` | Busca e fila de indexação; Go outbox/worker com retry, sem perder fila ou fazer pg_trgm substituir a decisão de identidade |
| `app/api/cron/awin`, `catalog-search`, `cleanup-unavailable-offers`; `deploy/hetzner` | Jobs Go com concorrência limitada, lease, retry/backoff e chave idempotente. Preservar agenda; não executar crons dos dois lados como escritores concorrentes |
| `lib/admin-seo.ts`, `seo-workbench.ts`, `openai-seo.ts`, `openai-blog.ts`, `openai-stories.ts` | Search Console OAuth/dados, tokens criptografados, geração editorial e limites/custos; migrar por módulo com respostas de fornecedores simuladas; nenhuma geração paga em testes |
| `lib/blog-*`, `story-*`, `/api/blog`, stories | Conteúdo, referências a produtos, publicação e imagens; preservação integral de documentos e mídia; UI/SSR continuam Next |
| `app/api/data`, `reactions`, `engagement`, `product-metrics`, `popular-comparisons` | Biblioteca, perfis, reações e popularidade: autorização por UID, idempotência/antiabuso e checks. São rotas Next, não endpoints Laravel a apagar |
| `lib/extension-auth.ts`, `product-capture.ts`, `/api/extension/import`, mobile auth | Credenciais de extensão/mobile, validação de captura e origem/permissão; preservar fluxos e testar leitores existentes |

## 3. Schema, fidelidade e integridade

Migrations MySQL criam 34 tabelas de aplicação, além de `migrations`: usuários/sessões/reset; cache/locks; fila/batches/falhas; quatro arquivos Firebase; products + quinze projeções raiz + duas projeções de biblioteca/reação; quatro tabelas de matching. A tabela de migrations do framework não será usada como histórico de migrations Go, mas seu conteúdo deve permanecer no arquivo da origem.

O PostgreSQL começa com schema compatível, não com uma normalização destrutiva. Preservar todas as tabelas/dados via snapshots verificáveis e `source_archive`, com bytes tipados originais, IDs e chaves. `documents` contém `payload_raw` (texto exato), versão SHA256, `payload`/`data` JSONB e campos indexáveis. Projeções de produtos/ofertas são derivadas, reconstruíveis e não descartam JSON desconhecido. Usuários e objetos de mídia têm tabelas dedicadas. Ofertas mantêm IDs por produto; não assumir unicidade global de um ID importado. Histórico e todas as coleções sem tabela continuam presentes.

- Valores monetários: centavos BIGINT; não converter preço por float. JSON numérico e DECIMAL via strings/decimal exato durante export/import. Registrar overflow/conversão inválida; não arredondar silenciosamente.
- IDs `AUTO_INCREMENT` de usuários/fila: preservar BIGINT e avançar sequence ao máximo importado. Não substituir UIDs, IDs de documentos, hashes ou slugs.
- UID/subject/IDs: comparação exata com collation `C`, sem case folding. Busca humana é separada (normalização e `pg_trgm`). Auditar unicidade de email conforme collation real da origem antes de aplicar unique no destino; uma constraint não pode descartar contas.
- Datas MySQL sem timezone: registrar timezone da conexão/exportação; importar como UTC somente após confirmação da origem. Timestamps dentro do JSON tipado continuam strings exatas. Rejeitar zero dates e conversões ambíguas com relatório.
- Nullable/boolean: distinguir campo ausente, JSON null, false, 0, string vazia, objeto vazio e array vazio.
- `JSONB` não guarda ordem/espaçamento; `payload_raw` preserva o hash consumido pelo frontend. Preservar JSON grande e inteiros sem conversão float64.
- Foreign keys: aplicar nas novas relações comprovadas (ex.: projeções/jobs); referências históricas a lojas/categorias ausentes devem ser relatadas, sem apagar produtos ou inventar pais. Preservar arquivo canônico mesmo quando projeção fica pendente.
- Índices guiados por consultas: coleção + ID/cursor; categoria + ativo + ID; owner/kind + ID; chaves de GTIN/modelo/anúncio; fila disponível/prioridade; GIN trgm de título apenas para recuperação. Evitar GIN indiscriminado em todo JSON de milhões de registros.

## 4. Arquitetura e operação

Monólito modular `backend-go`, API Gin, pgx/v5 + pgxpool, SQL estático gerado por sqlc, migrations SQL versionadas, Redis, binários api/worker/migrate e ferramentas de snapshot/validação. Sem Kafka/Kubernetes/microsserviços. SQL dinâmico somente na fronteira de consulta documental, com campos/operadores permitidos e valores parametrizados; documentar essa exceção em relação a sqlc.

Contexto e timeout de operação, limite de corpo, pool configurável, graceful shutdown, logs estruturados sem cookies/tokens/payloads, erros consistentes e métricas de latência/status/recursos. Readiness verifica PG e Redis; liveness não depende deles. Segredos só em ambiente/arquivos protegidos. Rotas internas mantêm token de serviço constante-tempo, sem expor API de commit ao navegador. Autenticação de usuário e CSRF/origem continuam separados desse token.

Redis não será fonte dos preços nem cache universal de documentos. No primeiro corte, leituras de documentos/contas, checks e commits não têm cache. Referências públicas e chaves de verificação podem ter TTL/invalidação específica; limites de requisição não compartilham namespace com preços. Qualquer cache posterior precisa ser igual nos testes comparativos e ter versão/geração que impeça repopular valor antigo após invalidar.

Jobs pesados usam PostgreSQL (`FOR UPDATE SKIP LOCKED`) com chave idempotente, lease, tentativas máximas, backoff com jitter e erro sanitizado. Redis pode apoiar rate limiting/cache sem se tornar uma segunda fila obrigatória. ACK/retry exigem token de lease, inclusive após expiração; jobs antigos não podem confirmar trabalho de outro worker. Uma outbox transacional registra invalidações/projeções, evitando gravar no PG e esquecer a fila.

## 5. Carga de dados e sincronização

1. Inventário do schema real em clone MySQL e backup privado consistente, incluindo arquivos de mídia e configuração de criptografia; não mudar o MySQL de produção.
2. Exportador com transação read-only/repeatable-read consistente, manifesto de tabelas/chaves, contagens e SHA256 por arquivo/linha. Não limitar exportação aos produtos. Arquivos privados fora do Git.
3. Importação para banco PG de testes explicitamente identificado: dry run por padrão, verificação de checksum/schema, transação/batches retomáveis, replay só de snapshot idêntico, recusa de destino com escritor ativo. Não oferecer "upsert irrestrito" que sobrescreva mudanças do Go numa repetição.
4. Validar todas as contagens e hashes, checksums de mídia, IDs/UIDs/links de afiliado e integridade entre documento/projeção. Comparar amostras determinísticas e bordas (null, Unicode, centavos, timestamp, aliases, oferta indisponível). Divergências bloqueiam corte.
5. Enquanto Laravel escreve, snapshot antigo não é sincronização. Preparar watermark/binlog em clone OU janela final com freeze de escritores (incluindo Node, extensão, cron, painel e métricas). Capturar alterações e exclusões até o watermark; revalidar antes de abrir Go. Nunca executar dois escritores independentes em bases diferentes presumindo consistência.
6. Depois de escritas no PG, reverter apenas Nginx perde dados novos. Rollback exige parar escritores, exportar journal/outbox/delta PG→MySQL com idempotência, validar replay em clone e só então restaurar origem; alternativamente manter freeze até decisão. Não anunciar rollback instantâneo sem validar isso.

## 6. Fases e critérios de aceite

| Fase | Entrega | Critério que libera a seguinte |
| --- | --- | --- |
| 1 | Este plano + inventário por rota/arquivo/tabela | Fronteiras e funcionalidades reais identificadas; divergência overlay/local documentada |
| 2 | Go/PG/Redis/Docker, migrations e núcleo documental | Testes unitários, SQL gerado verificável, integração em DB isolado, corrida/conflitos e limites |
| 3 | Snapshot MySQL→PG em testes, scripts de integridade | Contagens/digests/mídia/relacionamentos aprovados; repetição sem perda; fonte read-only |
| 4 | Contratos, auth/mídia/painel/matching | Cada rota essencial tem testes Laravel vs Go; diferenças não autorizadas bloqueiam corte |
| 5 | Importadores e workers | Mesmas fixtures de Amazon/Awin/ML/Magalu/Shopee/KaBuM, afiliados preservados, concorrência/retries e ausência de duplicação |
| 6 | SSR/ISR/SEO e carga | HTML/canonical/sitemap/redirects/JSON-LD equivalentes; k6 sem produção, erros e p95/p99 medidos com mesmo hardware/cache/conexões |
| 7 | Backup, sincronização final e ensaio de rollback | Restauração/replay validados em staging; nenhum módulo essencial pendente |
| 8 | Substituição gradual, somente com nova aprovação explícita | Métricas/alertas e períodos de observação definidos; Laravel preservado para retorno seguro |

Não marcar como migrado um módulo implementado apenas por proxy para Laravel/Node. Durante a transição esses serviços permanecem declarados e os gaps visíveis. Não remover rotas essenciais nem retornar sucesso fictício/JSON vazio para passar testes.

## 7. Contratos e testes

Fixtures idênticas em Laravel isolado e PG; comparação estrita de status, envelopes, tipos, campos ausentes/null, ordem de arrays, versões e URLs. Não remover hashes/timestamps arbitrariamente para o teste passar. Datas produzidas por uma gravação devem ser fixadas por clock de teste quando necessário. As únicas normalizações admissíveis no harness são origem de ambiente configurada e cabeçalhos de transporte sem semântica, declaradas explicitamente; não normalizar links públicos de afiliado.

Cobrir sessão válida/anônima/desativada, CSRF, state/PKCE/nonce, permissões, conflito de email/subject, upload/MIME/path traversal, biblioteca/reação, transações concorrentes e phantom query, rollback parcial, leases expirados, retry, idempotência, variante divergente e indisponibilidade de fonte. Não disparar APIs pagas ou scrapers de lojas como teste de integração padrão.

Benchmarks k6: perfis get/query/count/commit/controlado e catálogo; mesma máquina, dataset, conexões e política de cache. Medir RPS, erros, p50/p95/p99, CPU/RAM por processo e métricas PG/queries. Gerar arquivos de resultados reais; relatório deve dizer "não executado" onde faltar medição. Não inferir ganhos por usar Go.

## 8. Referências de implementação

Versões serão fixadas após verificar downloads e dependências reais. Fontes primárias consultadas: [Go estável](https://go.dev/dl/), [Gin](https://github.com/gin-gonic/gin/releases), [pgx](https://pkg.go.dev/github.com/jackc/pgx/v5), [sqlc/pgx](https://docs.sqlc.dev/en/stable/guides/using-go-and-pgx.html), [PostgreSQL JSON](https://www.postgresql.org/docs/current/datatype-json.html) e [Redis Go](https://redis.io/docs/latest/develop/clients/go/). Preservar o requisito de leitura dos guias locais do Next antes de qualquer alteração futura no frontend.

## 9. Progresso

- Inventário e diagnóstico: registrados acima e nos arquivos `reports/migration/`.
- API paralela implementada em `backend-go`: Gin, pgxpool, sqlc, migrations, Redis, get/query/count/commit, mapa/upload/mídia e infraestrutura de jobs. Escritas desabilitadas por padrão e no Compose. Nenhuma alteração no App Router ou origem pública.
- Snapshot local: exportação MySQL SELECT-only de 35 tabelas de fixture, importação transacional e replay idêntico; contagens exatas, hashes do arquivo/linhas e bytes/versões dos documentos verificados na primeira carga. Arquivo imutável guarda também as tabelas não usadas ainda pelo Go. Isso não comprova integridade do banco de produção, que não foi acessado.
- Contratos diferenciais executados com Laravel real isolado, clock fixo e comparação integral de status/corpo, inclusive hashes. Relatório detalhado em `reports/migration/VALIDATION.md`; não representam cobertura de todos os contratos.
- Continuação em 31/10: identidade/sessões, permissões, matching/Awin, projeção transacional, publicação da outbox, comando matching-index e cópia/verificação das 504 mídias históricas implementados e testados. O serviço TypeScript existente conseguiu ler e editar através do Go, preservando revisão, slug/metadados, preço e histórico. Cobertura/limites em `reports/migration/IMPLEMENTATION_STATUS.md`.
- Retorno PG→MySQL implementado como snapshot completo para clone vazio: schema/DDL, contagens, readback, mídia e drenagem de jobs validados em fixture de 35 tabelas; o Laravel leu os dados após o retorno. O modo de restauração é limitado a loopback e banco `_test`; não existe replay incremental em destino ocupado. Evidências e limites atuais em `reports/migration/IMPLEMENTATION_STATUS.md`.
- Em 31/10/2026, snapshot atual e mídia foram verificados em staging privado: 35 tabelas, 167.533 documentos e 8.402 produtos. Paridade dos dados/versões de todos os produtos, dez URLs SSR/SEO com o mesmo build e carga comparativa de leitura passaram. Resultados em `reports/migration/current-*.json`; limites em `backend-go/docs/BENCHMARKS.md`.
- O mesmo snapshot passou pelo retorno completo PG→MySQL em clone local vazio após escritas sintéticas no Go e drenagem da fila. O Laravel confirmou as 35 contagens, alterações documentais/hash, conta e mídia nova; `current-return-20261031.json` registra o resultado. Isso não executa freeze ou retorno em produção.
- Limpeza de ofertas indisponíveis portada para `cmd/offer-cleanup`: execução Go paginada, retenção de 60 dias, auditoria/produto atômicos, conflito com releitura e repetição idempotente. 202 casos diferenciais contra a regra TypeScript e testes PostgreSQL passaram. Dry run no snapshot atual percorreu 8.402 produtos sem alterações necessárias. A agenda/rota cron anterior não foi trocada; demais integrações continuam pendentes.
- Fila nativa da limpeza disponível por opt-in: enfileiramento deduplicado, relógio fixo, páginas com continuação idempotente e recuperação de lease. Importação/verificação do arquivo histórico Firebase também possuem comando Go; execução e comparação PHP em fixtures, além do arquivo local de 14/10, foram adicionadas à validação.
- Em 01/11/2026 a troca foi concluída em produção e o Laravel saiu do servidor: `reports/migration/laravel-removal-20261101.json` registra o root legado ausente, zero referências legadas ativas, remoção do pool PHP-FPM, dos timers de backup e do serviço de integrações antigos, e as verificações de produção aprovadas após a troca (8.402 produtos, 3 contas, 9.318 mídias). As bases MySQL não foram alteradas. **O Go substitui o Laravel desde essa data.**
- Pendências remanescentes: a validação de ingresso foi feita com upstreams de fixture, sem TLS de produção nem aprovação de OAuth; o procedimento operacional de retorno continua limitado a loopback e banco `_test`, sem replay incremental em destino ocupado; e não há comparação k6 em hardware equivalente nem capacidade comprovada para milhões de produtos.
- Métricas incluem contadores, duração acumulada e histograma Prometheus com buckets fixos; comparação k6/hardware equivalente está pendente. Não há resultado de performance ou capacidade comprovada para milhões de produtos.

### Continuação: produtos nativos, ISR e atualização Awin

- Categorias: POST nativo por `ADMIN_NATIVE_CATEGORIES_ENABLED`, desligado por
  padrão. Criação/configuração da home comparadas à rota original; seleção do
  representante protege concorrência e a outbox cobre o limite da home isolado.

- Produtos: CRUD/publicação e criação de marcas/lojas em Go por
  `ADMIN_NATIVE_PRODUCTS_ENABLED`, desligado por padrão. Regras/escritas
  comparadas ao TypeScript; navegador e retorno Laravel incluem o caminho nativo.
- Cache: teste real do standalone, outbox e worker passou na revalidação sob
  demanda e no TTL natural: 1.865 segundos reais, sem reduzir os 1.800 segundos
  do build existente; `reports/migration/native-isr-natural-20261031.json`.
- Awin: atualização das ofertas já mapeadas possui cliente/parser, serviço,
  comando e consumidor Go por opt-in. Validada sem chamadas reais ao provedor;
  importação interativa e demais integrações ainda dependem do TypeScript.
- Freeze, único escritor, retorno operacional e topologia de produção seguem
  pendentes. Flags de migração completa e rollback liberado permanecem falsas.

## 10. Substituição do lock global

A implementação paralela usa transação PG, constraints únicas de paths/projeções
e `pg_advisory_xact_lock` por coleção, com nomes ordenados e SHA256 truncado a
64 bits. A mesma coleção sempre produz a mesma chave; colisão entre nomes distintos
apenas reduz concorrência. Writes e checks adquirem todos os locks antes de ler,
sob READ COMMITTED. Coleções de usuário também adquirem a chave do collection group.
Todas as alterações canônicas/projeções/journal pertencem à mesma transação.

Isso substitui o lock único MySQL, permitindo coleções independentes, mas **ainda
serializa todos os commits de products**. Locks só por documento e constraints
não preservam checks de consultas: outra transação pode inserir um produto que
passa no filtro e criar um phantom. Não anunciar escalabilidade de escrita antes
de medir esse gargalo. Futuro refinamento pode usar SERIALIZABLE com retries
limitados, índices seletivos e testes diferenciais, após medir abortos sob carga.
Qualquer escritor SQL externo que não participe do protocolo invalida a garantia.

## 11. Ofertas e especificações: desenho posterior condicionado a acesso

As tabelas iniciais preservam projeções comprovadas no código e JSON canônico.
Não foi criada uma tabela por coleção arbitrária. Para decidir novas projeções,
medir filtros/ordenações reais, distribuição de ofertas por produto, volume de
especificações, planos SQL e custo de atualização; não assumir que cada atributo
merece índice ou coluna.

| Acesso comprovado / necessidade | Projeção proposta, reconstruível |
| --- | --- |
| Menor preço e disponibilidade por produto/categoria | `offer_projection`: chave composta `(product_source_hash, offer_id)`, source_version, store_id nullable, price_cents BIGINT nullable, estado de disponibilidade preservado, URL afiliada original, timestamp de origem e JSONB residual. Índice por produto/preço apenas para ofertas elegíveis segundo a regra atual |
| Busca por variante/especificação curada | `spec_projection`: produto, identidade da entrada, keySlug original, value_text original, source_version, ordinal e JSONB residual; valor numérico/unidade só quando o parser existente comprovar equivalência |
| Facetas de capacidade/RAM/marca | Índices parciais para chaves selecionadas após análise; não usar string similar como identidade de variante nem inventar unidade ausente |
| Auditoria e reconstrução | Comparar source_version com versão canônica, backfill em lotes, deletar projeção de oferta removida na mesma transação e verificar resultados em shadow reads antes de habilitar |

Não impor unicidade global a offer_id, GTIN ou título sem auditar duplicados e
variantes. `pg_trgm` recupera candidatos; confirmação exige compatibilidade dos
atributos relevantes. Histórico de preço, alias e documento original continuam
preservados. Essas projeções são **propostas**, não endpoints já migrados.
