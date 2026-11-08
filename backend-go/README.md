# Comparacel Go — API paralela em validação

O Laravel continua necessário. Não apontar o Next.js, extensões ou coletores para
esta API em produção. O painel completo, os fluxos de integração e o rollback
após gravações ainda têm funcionalidades essenciais pendentes. Consulte [o plano](../MIGRATION_PLAN.md).

## Ambiente local

Requer Go 1.27.3, Docker Compose e sqlc 1.31.1. As portas estão vinculadas a
127.0.0.1; senhas padrão servem apenas para desenvolvimento isolado.

```sh
export FRONTEND_SERVICE_TOKEN='development-token-for-isolated-migration-tests'
docker compose up -d postgres redis
export DATABASE_URL='postgres://comparacel:local-development-only@127.0.0.1:15432/comparacel_go_dev?sslmode=disable'
export REDIS_URL='redis://127.0.0.1:16379/0'
go run -tags=nomsgpack ./cmd/migrate                 # dry run
go run -tags=nomsgpack ./cmd/migrate --apply --database=comparacel_go_dev
docker compose --profile app up -d --build api
curl --fail http://127.0.0.1:18080/readyz
```

Migrations são explícitas e verificadas por checksum; iniciar a API não executa
migrations. `WRITES_ENABLED` é falso por padrão. O Compose mantém esse bloqueio.
Para escrita em testes, habilitar somente num banco descartável já inicializado
com um snapshot. Não criar uma importação fictícia num banco real.

## Endpoints implementados

Todas as rotas internas exigem `Authorization: Bearer <FRONTEND_SERVICE_TOKEN>`.
Elas têm timeout e limite de corpo; o rate limit interno por IP é opcional. Não expor o token
no navegador; o Next continua intermediando autorização e regras de negócio.

| Método / caminho | Corpo / resposta |
| --- | --- |
| POST `/api/v1/internal/get` | `{paths, fields?}` → `{documents:[{path,data,version}]}` |
| POST `/api/v1/internal/query` | `{collection,group?,filters?,order?,after?,limit?,fields?}` → `{documents,version}` |
| POST `/api/v1/internal/count` | Mesmo filtro → `{count}` |
| POST `/api/v1/internal/commit` | `{writes:[{path,operation,data?,merge?}],checks?}` → `{committed:true}` |
| POST `/api/v1/internal/images` | `{names:[]}` → `{images}`; vazio legado é `[]` |
| POST `/api/v1/internal/upload` | `{name,bytes,contentType}` → `{url}`; escrita precisa estar habilitada |
| GET `/api/v1/media/:hash` | Bytes da imagem local, MIME e cache imutável |
| GET `/healthz`, `/up` | Liveness |
| GET `/readyz` | PG, Redis e schema; `migration_complete:false` é intencional |
| GET `/api/v1/internal/metrics` | Contadores, duração acumulada, memória, goroutines e pool |

Filtros: `==`, `!=`, `>=`, `<=`, `>`, `<`, `in`, `array-contains`, conforme
restrições do DocumentStore legado. `products.isActive/categorySlug` não aceitam
`in`. Cursor exige uma ordenação por `__name__`. Limites: 200 documentos por get,
500 writes/checks, 12 filtros, 3 ordens, 10.000 resultados. Campos são identificadores
permitidos; SQL dinâmico usa parâmetros. Ordenação numérica continua textual onde
o legado faz isso. Hashes dos snapshots preservam bytes MySQL originais.

## Snapshot e testes

`MYSQL_SOURCE_DSN` deve usar usuário com **somente SELECT**, sem dados no comando
ou Git. O exportador abre transação somente leitura/repeatable read. O diretório
de destino precisa ser novo; contém dados pessoais e deve permanecer privado.

```sh
go run ./cmd/snapshot --mode=export --directory=/caminho/privado/snapshot
go run ./cmd/snapshot --mode=verify --directory=/caminho/privado/snapshot
go run ./cmd/snapshot --mode=import --directory=/caminho/privado/snapshot
go run ./cmd/snapshot --mode=import --directory=/caminho/privado/snapshot --source-timezone=UTC --apply --database=comparacel_go_dev
```

Confirmar timezone real; `UTC` acima é exemplo, não inferência sobre produção.
Primeira carga é transacional, recusa destino ocupado e falha em tabela/coluna
desconhecida. Replay de snapshot idêntico valida o arquivo imutável sem restaurar
linhas antigas sobre gravações novas. Não há sincronização incremental implementada.
Arquivos de mídia precisam de cópia/verificação separada; metadados não são bytes.
Para milhões de registros ainda falta medir duração, espaço e custo da transação.

```sh
go test -tags=nomsgpack ./...
go vet -tags=nomsgpack ./...
sqlc generate
docker exec comparacel-go-dev-postgres-1 createdb -U comparacel comparacel_go_test
export TEST_DATABASE_URL='postgres://comparacel:local-development-only@127.0.0.1:15432/comparacel_go_test?sslmode=disable'
go test -race -tags=nomsgpack,integration ./...
docker compose -f compose.yaml -f compose.contract.yaml --profile contract up -d mysql-contract
node scripts/test-rollback.mjs
```

O harness de rollback usa fixture MySQL em 13306 e schema PG exclusivo, restrito
à base `comparacel_local_test` do container de contrato. Nunca fornecer conexão
de produção a esse harness.

Os contratos diferenciais contra o Laravel (`scripts/test-contracts.mjs`,
`tests/reference.php` e as suítes com a tag `contract`) foram removidos em
08/11/2026, junto com o overlay `deploy/laravel-admin`. Não há mais oráculo PHP
para comparar hashes `wire.version`, identidade de produto ou correspondência
Awin; o histórico do Git preserva tudo isso no commit anterior à remoção.

O worker suporta leases, SKIP LOCKED, retries e idempotência. O handler de
invalidação de cache está ligado ao binário e a outbox é publicada na transação
do produto. As integrações TypeScript existentes são preservadas; sua validação
completa e as telas administrativas permanecem pendentes. Não iniciar cron duplicado.

### Cadastro nativo e revalidação do Next

`ADMIN_NATIVE_PRODUCTS_ENABLED=true` habilita criação, edição, exclusão e mudança
de publicação em `/painel/servicos/products`, além da criação de marcas/lojas em
`references`. Exige `ADMIN_MVC_ENABLED=true`, `WRITES_ENABLED=true`, sessão,
permissão da operação, CSRF e origem aprovada. O padrão é `false`. Esses caminhos
funcionam sem o serviço TypeScript; as demais integrações ainda o utilizam.

O serviço mantém revisão otimista, referências, campos desconhecidos, curadoria,
histórico de preço e auditoria na transação documental. A outbox acompanha o
commit. Validação, normalização de URLs/preços/especificações e escritas foram
comparadas ao TypeScript original; o navegador real usa o caminho Go. O ensaio
de retorno inclui produto criado pelo novo serviço e especificação numérica
acima de 2^53, conferidos pelo Laravel restaurado.

O worker só confirma uma invalidação após HTTP 200 com JSON `{ "updated": true }`.
HTML, redirects e respostas sem confirmação geram retry. O ensaio abaixo sobe
uma cópia privada do standalone existente, usa Go/PG e worker reais e bloqueia
rede externa. Cobre criação após 404 em cache, edição, rascunho, sitemap,
republicação e exclusão, conferindo H1, SEO, canonical e JSON-LD:

```sh
TEST_FRONTEND_BUILD=/caminho/do/projeto/.next/standalone \
TEST_FRONTEND_ISR_WAIT_SECONDS=0 \
go test -race -tags=nomsgpack,integration ./internal/httpapi \
  -run TestFrontendISRWithNativeWritesAndRealWorker -count=1 -timeout=40m -v
```

Para verificar também a expiração natural de 1.800 segundos, use
`TEST_FRONTEND_ISR_WAIT_SECONDS=1865`. O teste aguarda tempo real com o worker
pausado e mantém o TTL e o build originais. Não execute dois ensaios simultâneos:
ambos usam a porta local 29320. `TEST_DATABASE_URL` deve apontar ao banco local
`_test`; o schema é exclusivo e removido após a execução. Relatórios podem ser
gravados por `TEST_FRONTEND_REPORT=/caminho/relatorio.json`.

Ensaio concluído em 31/10/2026: revalidação sob demanda e expiração natural
passaram no build `A7eCoIU8Vgh_kFqerHGhQ`; relatório na raiz
`reports/migration/native-isr-natural-20261031.json` (11 verificações).

### Gestão nativa de categorias

`ADMIN_NATIVE_CATEGORIES_ENABLED=true` habilita o POST de
`/painel/servicos/categories` diretamente em Go. O padrão é `false`; o gateway
continua exigindo sessão, `categories.manage`, CSRF, origem aprovada e escrita
habilitada. Cria categorias com slug/URLs reservadas compatíveis com a rota
original ou atualiza limite, ordem, visibilidade e produto representativo na home.

Representantes devem existir, estar ativos, ter imagem e pertencer à categoria.
Checks de versão do produto e da consulta de categorias impedem que uma alteração
concorrente aprove uma seleção inválida. Categoria/configuração e auditoria são
atômicas. A outbox invalida também alterações isoladas em
`siteSettings/categories`, inclusive com lista de categorias vazia.

O harness executa a rota Next original em 58 casos e compara erros e todas as
escritas. Testes PG conferem persistência, rollback e concorrência; HTTP funciona
sem runtime TypeScript, com os gates de segurança. O navegador cria uma categoria,
salva a configuração da home e confere os valores após recarregar.

### Atualização nativa de ofertas Awin já vinculadas

`cmd/awin-sync` porta a atualização de preço/disponibilidade das ofertas que já
possuem `adminImportSources` com programa/feed. Valida aprovação, domínio,
publisher e identidade do link; aceita somente BRL. Downloads rejeitam redirects,
hosts externos, CSV parcial, gzip inválido, tamanho excessivo e encoding UTF-8
inválido. Esse último caso é recusado integralmente para impedir que substituição
de bytes altere a identidade de uma linha. Feed vazio/inválido não oculta ofertas.
Estoque indefinido não reativa oferta oculta. Não descobre produtos nem substitui
as telas de importação, matching e geração de links ainda em TypeScript.

```sh
# Sem acesso ao banco, à Awin ou à fila por padrão:
go run -tags=nomsgpack ./cmd/awin-sync
# Somente em ambiente explicitamente configurado para escrita:
go run -tags=nomsgpack ./cmd/awin-sync --apply --database=NOME_EXATO \
  --enqueue --run-key=ENSAIO_20261031
```

Aplicação exige `WRITES_ENABLED=true`, `AWIN_PUBLISHER_ID`, `AWIN_API_TOKEN` e
`AWIN_FEED_KEY`. O worker consome essa tarefa somente com `AWIN_SYNC_ENABLED=true`
(padrão `false`), em consumidor separado com concorrência 1 e lease de 330s.
O lease documental também impede duas execuções simultâneas; cada rodada limita
o processamento a 2.000 fontes/220s e preserva cursores para a próxima rodada.
O comando usa chave de 15 minutos por padrão; `--run-key` permite fixá-la.
As versões do feed tornam replay idempotente. Falhas individuais aparecem nos
contadores, como no serviço anterior; nenhuma credencial/URL privada entra nos
logs. Não habilite junto ao cron anterior. A certificação usa transportes HTTP
simulados, sem chamadas comerciais ou credenciais reais.

Veja [rollback](docs/ROLLOUT_ROLLBACK.md) e [benchmarks](docs/BENCHMARKS.md).
O [plano de corte](docs/CUTOVER_GATES.md) detalha escritores, freeze, drenagem,
snapshot final e os gates restantes. A topologia privada em containers possui
overlay `compose.integrations.yaml` e ensaio
`scripts/test-container-integrations.mjs`. O teste não publica portas nem grava
no banco; verifica loopback Go↔Node, token e isolamento da porta privada.
Para exportação por streaming, carga de clone privado e comparação dos dois
backends com dados atuais, veja [o ambiente de staging](staging/README.md).

### Limpeza de ofertas indisponíveis em Go

`cmd/offer-cleanup` executa a regra de retenção de 60 dias diretamente no Go,
sem chamar o worker TypeScript. Percorre produtos em páginas de até 200, mantém
rascunhos despublicados e ignora produtos consolidados (`mergedInto`). Cada
produto alterado e sua auditoria são gravados atomicamente, com revisão,
projeções, journal e invalidação de cache na outbox. Um conflito relê o documento
atual; uma oferta recuperada por outra edição não é removida com dados antigos.

Com `DATABASE_URL` apontando para o clone de teste:

```sh
# Simulação padrão: somente leituras, sem auditoria/outbox.
go run -tags=nomsgpack ./cmd/offer-cleanup --page-size=100
# Aplicação explícita no banco confirmado:
WRITES_ENABLED=true go run -tags=nomsgpack ./cmd/offer-cleanup \
  --apply --database=comparacel_cleanup_test --page-size=100
```

O comando retorna contagens, sem dados de produtos. Repetição sem novas mudanças
não gera revisão/auditoria adicional. Falha interrompe a execução, preservando
as transações de produtos já concluídas; uma nova execução pode retomá-las sem
duplicar alterações. O worker de cache precisa consumir a outbox após aplicação.

Datas numéricas em milissegundos, objetos seconds/_seconds, timestamps tipados,
ISO com fuso, datas ISO sem horário e RFC1123 com offset numérico são aceitos.
Strings de data fora desses formatos, ofertas malformadas e nome/revisão de tipo
não suportado recusam a alteração daquele produto. Não adivinhar formatos locais
de `Date.parse`. A simulação estima mudanças no estado lido; não garante ausência
de conflitos ou validações adicionais durante aplicação.

A agenda e a rota cron Next continuam no fluxo anterior. Este comando não instala
timer e não habilita outro escritor. A troca da agenda exige ensaio e ativação
única do escritor antes do corte.

Para execução retomável pela fila, depois de habilitar apenas no worker de teste
`OFFER_CLEANUP_ENABLED=true` e `WRITES_ENABLED=true` e configurar a invalidação de
cache, enfileire a execução explicitamente:

```sh
WRITES_ENABLED=true go run -tags=nomsgpack ./cmd/offer-cleanup \
  --enqueue --apply --database=comparacel_cleanup_test --page-size=20
```

O run key padrão é a data UTC (a agenda antiga executa diariamente às 06:17 UTC).
`--run-key=...` permite identificar outro ensaio; a mesma chave não pode ser
reutilizada com outro dia/tamanho de página. O primeiro enqueue fixa o relógio da
retenção; chamadas concorrentes retornam o mesmo job. Cada job processa uma
página e agenda a próxima com chave idempotente, sob lease/retry do worker.
Interrupção antes do acknowledgement repete a página sem duplicar auditoria.
O handler permanece desabilitado por padrão. Não habilitar duas agendas.

### Arquivo histórico Firebase diretamente no Go

`cmd/firebase-archive` substitui os comandos históricos `firebase:import` e
`firebase:verify` no ensaio local. Aceita o formato original
`comparacel-firebase-v1`; não é o ZIP/snapshot do MySQL atual. Sem `--apply`,
`--mode=import` apenas verifica os arquivos e não conecta ao banco.

```sh
go run -tags=nomsgpack ./cmd/firebase-archive --mode=verify-files \
  --directory=/arquivo-privado-original
WRITES_ENABLED=true go run -tags=nomsgpack ./cmd/firebase-archive --mode=import \
  --directory=/arquivo-privado-original --media-root=/midia-privada-existente \
  --apply --database=comparacel_archive_test
go run -tags=nomsgpack ./cmd/firebase-archive --mode=verify-database \
  --directory=/arquivo-privado-original --media-root=/midia-privada-existente \
  --database=comparacel_archive_test
```

Importação/verificação de banco aceitam somente DSN loopback e banco `_test`
confirmado. O schema deve conter apenas migrations, sem dados. A importação é
transacional, recusa paths duplicados, conflito de email, projeto divergente e
contagens inconsistentes. Senhas Firebase ficam arquivadas; nunca viram senha
Laravel. UID, claims, campos desconhecidos e payloads tipados são preservados.
O vínculo Google continua no comando `identity-audit`, sem consolidação por email.

Documentos usam a representação JSON compatível com MySQL para manter versões
iguais ao importador PHP; contas/metadados usam comparação JSON exata de números,
sem conversão para float64. A verificação confere dados de consulta, projeções,
identidade, MIME e arquivos, em transação read-only. Replay de arquivo já importado
verifica o estado e nunca sobrescreve edições posteriores.

Blobs são copiados para caminhos privados estáveis com SHA256 e permissões 0600,
sem sobrescrever arquivo diferente. Falha SQL pode deixar cópias privadas já
verificadas, reutilizáveis numa nova tentativa. Preserve o arquivo original.
Esse fluxo não cria baseline MySQL para retorno nem sincronização incremental;
o corte atual continua usando o snapshot completo MySQL→PG ensaiado acima.

A comparação direta com o Laravel (`MIGRATION_TEST_ARCHIVE` com
`MIGRATION_NATIVE_ARCHIVE`) não existe mais: dependia do oráculo PHP removido em
08/11/2026. A importação do arquivo histórico continua verificável pelo comando
`firebase-archive` e pelos testes Go de `internal/firebasearchive`.

O harness usa exclusivamente os bancos descartáveis locais de contrato. A imagem
Docker inclui `firebase-archive`, `offer-cleanup` e o worker atualizado.
O parâmetro opcional `--import-time=RFC3339` fixa o relógio apenas nos ensaios
locais de importação, permitindo comparar também os timestamps das contas com
o PHP. Sem esse parâmetro, a importação usa o horário atual.


## Módulos adicionais validados em 31/10

Identidade/sessões OAuth/PKCE/CSRF, matching/Awin, índice de identidade,
serialização de números/objetos, mídia histórica e gateway administrativo foram
acrescentados. A suíte do serviço TypeScript real lê e grava através do Go,
incluindo edição, revisão otimista, slug/metadados, ofertas e histórico.
Isso não certifica a integração completa Amazon/Awin nem todas as telas.
Consulte [os endpoints atuais](docs/ENDPOINTS.md) e
[o relatório atualizado](../reports/migration/IMPLEMENTATION_STATUS.md).

Comandos adicionais, somente para clone confirmado:

```sh
go run -tags=nomsgpack ./cmd/identity-audit --database=comparacel_go_test
go run -tags=nomsgpack ./cmd/matching-index --database=comparacel_go_test --apply --chunk=200
go run -tags=nomsgpack ./cmd/media-sync --database=comparacel_go_test --mode=verify --target-root=/caminho/privado/clone
```

`identity-audit` sem `--apply` reverte a reconstrução das chaves; não altera contas.
`matching-index` reconstitui somente projeções derivadas, com o lock transacional
usado pelos commits; não muda produtos, versões ou slugs. `media-sync --mode=copy`
exige origem/destino explícitos, é dry run sem `--apply`, e nunca sobrescreve um
arquivo existente com conteúdo diferente. A imagem Docker contém esses comandos
e o auxiliar Python com RapidFuzz fixado.

Para incluir o serviço TypeScript real na suíte integrada, compile-o fora da árvore:

```sh
# Executar na raiz do projeto:
ADMIN_BUILD_DIR=/tmp/comparacel-go-admin-runtime node scripts/build-admin-integrations.mjs --with-dependencies
# Executar em backend-go, com as URLs locais de teste acima e TEST_REDIS_URL:
TEST_ADMIN_RUNTIME_DIR=/tmp/comparacel-go-admin-runtime go test -race -tags=nomsgpack,integration ./...
```

O teste cria schemas exclusivos, inicia um worker Node com ambiente mínimo e
invalidação HTTP local e não chama APIs afiliadas ou serviços Google.

### Ensaio do painel no navegador

Com o runtime compilado acima, PostgreSQL de teste, Redis isolado e Chrome em
`/usr/bin/google-chrome`, execute em `backend-go`:

```sh
TEST_ADMIN_RUNTIME_DIR=/tmp/comparacel-go-admin-runtime \
TEST_ADMIN_BROWSER_SCRIPT="$PWD/tests/browser/admin.mjs" \
go test -race -tags=nomsgpack,integration ./internal/httpapi -run 'TestExistingTypeScriptServiceWithGoBackend|TestAdminSearchConsoleRedirectAndCallback' -count=1
```

O teste Go cria as sessões e o servidor em porta loopback dinâmica, executa o
Playwright instalado no projeto e valida os documentos gravados. O navegador
bloqueia requisições para qualquer outra origem. Exercita criação e edição,
persistência após recarregar, campos SEO, conflito entre abas, permissões de
funcionário (incluindo PATCH negado pelo serviço real) e logout. Verifica também
que salvar ofertas sem mudar preço não duplica histórico. Não usa login Google
externo: o handoff OAuth é coberto pela suíte HTTP com fornecedor simulado.

O mesmo ensaio verifica correspondências pendentes: CSRF, confirmação explícita,
permissão `import.manage`, rejeição de variante divergente, aprovação da variante
compatível, remoção da fila e vínculo/ator gravados no PostgreSQL.

`seo.mjs` é iniciado pelo teste Search Console quando a variável do navegador
está habilitada. Usa um serviço HTTP simulado para verificar o contrato do
gateway: redirect Google, escopo/HttpOnly do cookie, callback, remoção do cookie
e retorno sempre à origem de gestão configurada. A resposta local que aponta
ao Google é interceptada antes do redirect. Esse teste não valida a troca de
tokens, a expiração do state ou a criptografia do serviço TypeScript.

`editorial.mjs` exercita publicação de artigo e Web Story, rejeição sem revisão,
persistência e recarga dos editores. O worker recebe um preload exclusivo do
teste (`tests/fixtures/worker-network.cjs`): somente o Go/cache loopback e uma
imagem vertical PNG gerada como fixture são permitidos por `fetch`. Não usa IA,
Google ou lojas. As chamadas HTTP adicionais validam agendamento, retirada para
rascunho, revisão antiga e importação de captura Amazon: rascunho, vínculo de
origem, cooldown, replay sem duplicar ficha/histórico e captura expirada ou de
outro anúncio. O relógio do orçamento é alterado apenas na fixture descartável
para testar o replay sem aguardar o cooldown real.

### Snapshot PostgreSQL para ensaio de rollback

Depois de importar um snapshot verificado, é possível exportar o estado atual
do PostgreSQL no formato de tabelas da origem MySQL. O ID do baseline é o SHA256
do manifesto original, informado na verificação. Executar somente no clone:

```sh
go run -tags=nomsgpack ./cmd/snapshot --mode=export-postgres \
  --baseline="$VERIFIED_SNAPSHOT_ID" --source-timezone=UTC \
  --directory=/caminho/privado/novo-candidato
go run -tags=nomsgpack ./cmd/snapshot --mode=verify \
  --directory=/caminho/privado/novo-candidato
```

`UTC` exige confirmação, como na importação. O comando lê uma transação
repeatable read/read-only, exporta as linhas atuais (inclusões e alterações;
linhas excluídas ficam ausentes), conserva `payload_raw` como `payload` e não
abre conexão MySQL. Recusa baseline não verificado, tabelas povoadas sem
mapeamento, hashes documentais inconsistentes e diretório existente. Converte
booleanos/nulls/datas para o formato SQL de origem e cria arquivos privados com
contagens/checksums. JSONB fora do payload documental pode ser reserializado.

O arquivo `rollback-export.json` marca `rollback_ready:false`. Este candidato
deve ser restaurado **em clone vazio**, nunca aplicado como upsert em banco com
linhas antigas: isso conservaria exclusões indevidamente. O sidecar vincula o
checksum do manifesto e registra os jobs Go pendentes. Antes da exportação,
suspender escritores e drenar o worker; um candidato com jobs não concluídos
é recusado pelo restaurador. Os jobs Laravel da tabela `jobs` são preservados.

### Restauração em MySQL local vazio

O schema original precisa existir num banco **vazio**, de nome terminado em
`_test`, acessível por TCP em `127.0.0.1`. Configure `MYSQL_RESTORE_DSN` no ambiente
para esse clone. O restaurador não executa o DDL do manifesto e não altera schema.
Verifica tabelas, colunas, índices, collations, constraints e engine InnoDB.

Copie a mídia do PostgreSQL para uma raiz separada usando `media-sync --mode=copy`
conforme a seção anterior. A raiz de destino deve existir. O restaurador verifica
os arquivos contra o snapshot, inclusive tamanho, caminho e SHA256, antes da
carga e novamente antes do commit:

```sh
go run -tags=nomsgpack ./cmd/snapshot --mode=restore-mysql \
  --directory=/caminho/privado/novo-candidato --database=comparacel_restore_test \
  --source-timezone=UTC --media-root=/caminho/privado/midia-restaurada
# Após o dry run, somente no mesmo clone vazio:
go run -tags=nomsgpack ./cmd/snapshot --mode=restore-mysql \
  --directory=/caminho/privado/novo-candidato --database=comparacel_restore_test \
  --source-timezone=UTC --media-root=/caminho/privado/midia-restaurada --apply
```

A carga é uma transação serializable com leitura de volta de cada linha e
contagens/checksums. Não faz deletes, upserts ou desabilitação de chaves externas.
Recusa banco ocupado, trigger, schema diferente, fila Go não drenada, mídia
inconsistente e conversão de data com perda de precisão ou horário ambíguo de
DST. O payload documental deve retornar do MySQL com os mesmos bytes/hashes.
Um erro desfaz todas as linhas inseridas; o contador AUTO_INCREMENT pode avançar
após rollback, como ocorre no MySQL. Não há override para destino de produção.

O ensaio abaixo cria dois schemas descartáveis com o DDL das 35 tabelas do
container de contratos, faz MySQL→PG→MySQL após escritas, drena o worker e confere
documentos, conta e mídia através do Laravel real. Não altera os dados da base
de referência; os dois schemas e o bootstrap PHP temporário são removidos:

```sh
# PostgreSQL/Redis e mysql-contract locais já iniciados; PHP/vendor disponíveis.
node scripts/test-rollback.mjs
# Para incluir toda a suíte integrada e os navegadores configurados acima:
node scripts/test-rollback.mjs --all
```

Além dessas fixtures, o ensaio de 31/10/2026 repetiu o retorno com snapshot atual
de 35 tabelas e 167.533 documentos, incluindo alterações sintéticas no Go. Carga
com readback e mídia passou; o Laravel confirmou os dados no MySQL restaurado.
Evidência: `reports/migration/current-return-20261031.json` na raiz. Ainda faltam
freeze/reabertura dos escritores e ensaio da topologia de produção antes do
corte. Backups PG, snapshots, mídia e journals continuam preservados.
