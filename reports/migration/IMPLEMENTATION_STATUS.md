# Estado da substituição — 31/10/2026

Preparação operacional: serviço privado empacotado e comunicação Go↔Node
verificada em containers com namespace compartilhado. Porta Node restrita a
loopback, token obrigatório, zero portas publicadas no ensaio e nenhuma escrita
no banco. Overlay usa estado persistente e ordem de desligamento. API com painel
habilitado agora aguarda até 250s na drenagem, em vez de encerrar em 20s enquanto
uma importação de até 220s ainda pode estar ativa. Suíte completa e vet passaram.
Relatório `container-integrations-20261031.json`; plano `backend-go/docs/CUTOVER_GATES.md`.
Decisão sobre TypeScript temporário, fornecedores/OAuth reais, escritores do
destino, freeze/snapshot final e retorno operacional ainda são gates de corte.

**API paralela funcional; substituição completa ainda não liberada.** Não houve
acesso/gravação em produção, deploy, remoção do Laravel ou alteração de fontes
Next.js nesta continuação. O screenshot não comprova equivalência SSR/ISR.

Continuação: gestão de categorias agora possui POST Go por opt-in
`ADMIN_NATIVE_CATEGORIES_ENABLED=false` por padrão. Criação e configuração da
home preservam regras, auditoria e campos desconhecidos. Checks de consulta e
produto protegem a seleção de representante contra alteração concorrente.
Alteração isolada de `siteSettings/categories` também publica invalidação na
outbox; antes somente mudanças em categorias/produtos/marcas/lojas o faziam.
58 casos diferenciais executam a rota Next original. PostgreSQL, HTTP sem
TypeScript e navegador cobrem criação, configuração e persistência, além dos
gates de permissão/CSRF/origem/escrita e rollback sem auditoria parcial.

Atualização desta continuação: CRUD/publicação de produtos e criação de
marcas/lojas possuem caminho Go por opt-in, sem depender do runtime TypeScript.
132 casos de validação, 270 de curadoria, 59 de gravação e 14 de
status/exclusão/referências foram comparados ao código original. Testes HTTP
conferem autorização, CSRF, origem, revisão e bloqueio global de escrita; o
navegador real e o retorno Go→MySQL→Laravel incluem essas escritas nativas.

ISR sob demanda passou no standalone existente, com Go e outbox/worker reais:
404→criação, edição de nome/preço, rascunho/sitemap, republicação e exclusão.
Evidência: `native-isr-ondemand-20261031.json`. A confirmação do worker exige
JSON `updated:true`; HTTP 200 com HTML não encerra o job. O ensaio natural também
passou: 1.865 segundos reais, worker pausado e TTL original de 1.800 segundos,
com nome/preço atualizados no mesmo build `A7eCoIU8Vgh_kFqerHGhQ`. Evidência:
`native-isr-natural-20261031.json`, com `naturalTTLPassed:true`, 11 verificações
e nenhuma chamada externa. Isso certifica esses fluxos locais, não o corte.

Awin: parser/download e atualização de ofertas previamente vinculadas agora têm
implementação Go, comando e fila opt-in (`AWIN_SYNC_ENABLED=false` por padrão).
Comparações com TypeScript e PostgreSQL real cobrem preço, estoque, vínculos,
histórico/auditoria, replay, lease/cancelamento, concorrência e enfileiramento.
Os testes usam feeds locais e transportes simulados. Importação interativa,
matching, geração de links e chamadas reais do provedor ainda não estão
certificados como fluxos inteiramente nativos. Nenhum cron foi ativado.

## Implementação e finalidade

| Módulo | Implementado e verificado |
| --- | --- |
| `identity` e rotas `auth` | UID/Google subject, colisões Unicode de e-mail sem merge, JWT RS256/certificados, OAuth state/PKCE, sessões JSON Laravel, AES-CBC/chaves anteriores, armazenamento opcional criptografado, CSRF/CORS/logout |
| Concorrência de sessão | Leituras simultâneas renovam atividade sem conflito; CAS impede requisição antiga de restaurar logout, com e sem armazenamento criptografado |
| `productidentity`, `matching`, `catalogprojection` | Regras do código e overlay, GTIN/modelo/variantes/Awin, OpenSearch com fallback local, decisões/revisões, projeção na transação do produto |
| Ofertas | Auxiliar Python/RapidFuzz existente preservado com timeout e concorrência limitada; fallback executado em Go, mantendo enum legado `php_fallback` |
| `adminproxy` e `/painel/servicos/*path` | Sessão/permissões/CSRF, caminhos restritos, origem loopback, dois cookies permitidos, sem redirect, upload e limites de corpo; timeout compatível com importações existentes |
| `documents` | JSON tipado/objetos vazios/números/hashes comparados a PHP/MySQL; lock transacional por coleção, checks de consulta, rollback atômico |
| Outbox | Publicada com produto/projeção/journal; rollback não deixa jobs ou chaves de identidade órfãs; worker invalida o Next pelo endpoint existente |
| `media-sync` | Dry run, cópia exclusiva, checksums, retomada e recusa de sobrescrita/caminho fora da raiz |
| `matching-index` | Reconstrói índices derivados em lotes sob lock de products; repetição não modifica documentos/versões ou duplica invalidações |
| `identity-audit` | Detecta conflitos e reconstrói chaves de conflito; dry run transacional, sem consolidar contas |
| Métricas | Histograma de latência Prometheus com buckets fixos, contadores HTTP, heap/goroutines/pool; sem labels por produto ou query |
| Readiness | Exige PostgreSQL/Redis e conjunto/checksums exatos das migrations; continua informando `migration_complete:false` |
| Docker | API, worker e comandos de migração/auditoria/mídia/índice; auxiliar Python existente com RapidFuzz fixado |

Migrations `002_identity` e `003_query_collation` complementam o schema documental.
A collation ICU fica restrita ao filtro VARCHAR de categoria. IDs, cursores e
hashes preservam comparação binária. Ofertas/especificações continuam nos JSONs;
não houve conversão indiscriminada nem mudança de URLs/metadados.

## Evidências locais

- `go test -race -tags=nomsgpack,integration ./...`, com runtime TypeScript real:
  passou em `/tmp/comparacel-final-tests.log`.
- `go vet -tags=nomsgpack ./...`: passou.
- `sqlc generate`, `go mod tidy`, `gofmt` e Pint do adaptador PHP de teste: executados.
- Contratos Laravel real × Go: 54 cenários HTTP e 29 cenários de identidade/ofertas
  passaram em `/tmp/comparacel-contract-offers-final.log`. Comparação integral de
  status/JSON/hashes; sessões criptografadas habilitadas. Cinco casos executam
  Python e um exercita o fallback; os demais preservam regras de família.
- Teste end-to-end do serviço TypeScript existente: leitura do catálogo, criação
  de marca, edição de produto com especificação e oferta, slug/metadados, preço,
  único registro de histórico e rejeição de revisão antiga passaram em
  `/tmp/comparacel-typescript-e2e-final.log`. Worker temporário com ambiente mínimo,
  cache local e banco descartável; não houve chamada a APIs afiliadas/Google.
- Snapshot histórico privado de 14/10: contratos de todas as 384 coleções e
  8.290 documentos passaram em 157,82 s, sem descartar versões. Inclui 483 produtos,
  1.575 históricos e 2 contas. Snapshot de 35 tabelas importado e replay validado.
- Mídia histórica: 504 arquivos/37.551.426 bytes copiados e verificados; 25 amostras
  públicas conferidas por bytes, MIME e cache. Log redigido em
  `/tmp/comparacel-historical-final.log`. O arquivo histórico não representa o
  estado atual de produção e não foi publicado.
- Build Docker local com API e novos comandos passou; repetir após mudanças de
  código. Registro do build final: `/tmp/comparacel-docker-verified.log`.
  Smoke da imagem, com rede desabilitada e filesystem somente leitura, confirmou
  RapidFuzz 3.14.6 e os sete binários Go executáveis.

Falhas intermediárias não foram ignoradas: a cota temporária foi recuperada
limpando apenas o cache próprio; o teste de ofertas foi ampliado para reproduzir
explicitamente o fallback do Laravel quando o auxiliar falha. Não eliminar campos
ou hashes para transformar divergência em aprovação.

## Bloqueios concretos do corte

### Continuação: validação HTTP do painel

As rotas HTML já presentes foram exercitadas após login Google com handoff real
entre os dois hosts de teste: dashboard, produtos/listagem/criação, preços, blog
e stories (listagem/criação), SEO, extensão, importação, integrações, Awin,
categorias, marcas, lojas, atividade e usuários (18 páginas). Todas retornaram
HTML 200 com configuração embutida, no-store e noindex, sem URLs rejeitadas pelo
template. O catálogo vazio é intencional nesse ensaio.

Também foram verificados redirects anônimos, rejeição do cookie anterior após
logout e permissões de funcionário: produtos/importação/integrações disponíveis;
usuários/SEO/criação editorial/criação de produto bloqueados com 403, e links
de usuários/SEO ausentes da navegação. Testes em
`admin_auth_integration_test.go` e `admin_service_integration_test.go`.

A suíte completa `go test -race -tags=nomsgpack,integration ./...` passou com
PostgreSQL/Redis isolados e runtime TypeScript local. Após ampliar a matriz de
funcionário, os dois testes afetados foram executados novamente sem cache.
Isso comprova renderização e controle de acesso HTTP.

### Continuação: navegador com worker e PostgreSQL reais

O ensaio `backend-go/tests/browser/admin.mjs` passou no Chrome headless usando
o servidor Go, o worker TypeScript compilado e um schema PostgreSQL descartável.
O Go fornece sessões de owner e funcionário, limita a duração do processo e
confere os documentos após o navegador terminar. Requisições externas são
bloqueadas pelo Playwright.

- Criação de produto pelo formulário e redirecionamento para a ficha criada.
- Edição persistida e recarregada, preservando os campos SEO.
- Segunda aba com revisão antiga: PATCH 409 e mensagem de erro visível.
- Funcionário com `products.view`: ficha visível, botão de salvar ausente,
  módulos restritos sem link, acesso direto e PATCH ao serviço real com 403.
- Logout por formulário e redirecionamento ao login ao tentar reabrir a ficha.
- Ausência de erros JavaScript não tratados; preço inalterado mantém somente
  um registro de histórico, confirmado diretamente no PostgreSQL.

Validação final: `go test -race -tags=nomsgpack,integration ./...` passou com
`TEST_ADMIN_RUNTIME_DIR` e `TEST_ADMIN_BROWSER_SCRIPT` habilitados. Comando de
reprodução no README do backend. Ainda faltam os demais fluxos no navegador,
especialmente publicação editorial e importações com fixtures das fontes,
antes de certificar o painel completo. Correspondências e gateway SEO receberam
a cobertura adicional descrita abaixo.

### Continuação: correspondências e gateway Search Console

O Chrome executou o formulário nativo de correspondências contra Go/PostgreSQL:
CSRF inválido retornou 419; ausência de confirmação explícita, 422; variante
com capacidade/cor divergentes, 422. A seleção compatível foi aprovada, saiu
da fila e exibiu a mensagem de confirmação. O teste Go conferiu o status
`approved`, o vínculo `adminImportSources` e `reviewedBy=owner`. Funcionário sem
`import.manage` recebeu 403 ao tentar aprovar pela rota real.

O novo `admin_seo_integration_test.go` e `tests/browser/seo.mjs` verificam o
contrato do gateway Search Console com serviço HTTP simulado: autorização do
serviço, início via POST, redirect Google, cookie OAuth HttpOnly com caminho
restrito, filtragem de cookies/query, retorno à origem de gestão configurada
mesmo quando o upstream aponta a outro host, `no-referrer` e limpeza do cookie.
A resposta local de redirect é interceptada antes do salto ao provedor no
ensaio final. Isso não certifica troca de tokens, expiração/uso único de state
ou criptografia do serviço TypeScript; esses fluxos continuam exigindo ensaio
próprio. Não houve autorização Google real.

A suíte completa `go test -race -tags=nomsgpack,integration ./...` passou com os
dois ensaios Chrome habilitados. A instabilidade de recursos nas execuções
intermediárias foi tratada encerrando a aba antiga e executando os contextos
de owner/funcionário em sequência; o Chrome limita processos de renderização.
Não houve deploy ou escrita em produção.

### Continuação: publicação editorial, captura e exportação para retorno

O teste com o serviço TypeScript real agora cria artigo e story pelo gateway Go.
No Chrome, publica ambos após revisão, rejeita publicação sem revisão e confere
persistência após recarregar os editores. As imagens do story são PNGs verticais
768×1024 gerados por uma fixture de rede, validando a leitura de imagem e suas
dimensões sem acessar mídia de produção. Nenhuma geração paga foi executada.
Agendamento, rejeição de publicação com data futura, retirada para rascunho e
revisão editorial desatualizada também passam pelo endpoint real.

Importação por captura Amazon: cria rascunho e vínculo de origem, aplica cooldown,
reutiliza ficha no replay e mantém um histórico por preço. Capturas expiradas ou
de outro anúncio são recusadas. Para o replay, somente o timestamp do orçamento
da fixture é zerado; não houve relaxamento do limite no código do produto.
Isso não cobre fetch/scraping das lojas nem migra as regras TypeScript para Go.

Novo `snapshot --mode=export-postgres`: exportação PostgreSQL somente leitura,
consistente por repeatable read, para o formato do snapshot MySQL do baseline
verificado. Preserva bytes de payload documental, inclui estado atual com novas
linhas/alterações e omite exclusões. Bloqueia diretório existente, inconsistência
de versão e tabela povoada ausente no baseline. Testes verificam payload com
objeto vazio/número acima de 2^53, booleano, NULL, precisão temporal, inclusão,
alteração, exclusão e permissões dos arquivos. O comando não abre conexão MySQL.
Nessa etapa o candidato era apenas exportável. A restauração, mídia, fila e
validação Laravel receberam a implementação adicional descrita abaixo.

Validação final: suíte completa com `-race`, PostgreSQL/Redis isolados, worker
TypeScript e os três ensaios Chrome passou; `go vet -tags=nomsgpack ./...` passou.
As quedas do Chrome nas execuções intermediárias foram rastreadas ao baixo
orçamento de memória, com 1,5 GB de cache Go no tmpfs; esse cache foi movido para
`node_modules/.cache/comparacel-migration/go-build`, fora de Git e em disco.
Não houve alteração de configuração, tráfego ou dados de produção.

### Continuação: restauração MySQL, mídia, filas e Laravel após retorno

Implementado `snapshot --mode=restore-mysql`, com dry run padrão e `--apply`
restrito a TCP loopback, nome confirmado terminado em `_test` e clone vazio.
Não executa DDL, deletes/upserts ou desabilitação de FKs. Verifica colunas, PK,
DDL/índices/collations/constraints, engine InnoDB e ausência de triggers. Faz
carga em transação serializable, leitura de volta de cada linha e conferência
de contagens/checksums. Payload documental exige bytes exatos do MySQL.

O sidecar passou a vincular o hash do candidato e a registrar jobs Go pendentes.
Restauração exige fila drenada; nenhum job desconhecido/falho é convertido ou
descartado. No ensaio, o worker real processou as invalidações com endpoint local.
A fila Laravel foi preservada com seu payload. A mídia nova foi copiada pelo
`media-sync` e verificada contra o candidato antes da carga e antes do commit;
arquivo ausente/corrompido é recusado.

`scripts/test-rollback.mjs` prepara bootstrap PHP temporário, cria dois schemas
MySQL descartáveis com as 35 tabelas do schema real e executa MySQL→PG→MySQL após
criação/edição/exclusão documental, criação de conta, desativação/claims/sessão,
projeção e aprovação de correspondência e upload de mídia. O Laravel restaurado
confirma SHA256 do documento, ausência do excluído, UID/desativação e a imagem
com os mesmos bytes, MIME e cache imutável. A sessão foi preservada por readback
SQL; isso não certifica um novo login OAuth após retorno.

O teste também confirma: dry run sem gravações, recusa de clone ocupado, destino
remoto, schema divergente, fila pendente e mídia ausente/corrompida. Uma falha de
precisão de data após inserts anteriores deixa o clone sem linhas. Testes puros
cobrem microssegundos, fusos, DST ambíguo/inexistente e número JSON acima de 2^53.

O ensaio identificou diferença de precisão nas escritas Go de contas, projeção
de matching e aprovação. Esses timestamps SQL agora seguem o binding Laravel
`Y-m-d H:i:s`; timestamps dentro do JSON continuam com frações e hashes exatos.
O restaurador continua bloqueando dados já existentes que perderiam precisão.

Validação final: `node scripts/test-rollback.mjs --all` passou sem cache, com
`-race`, MySQL/PostgreSQL/Redis, worker TypeScript, três ensaios Chrome e Laravel.
Contratos diferenciais Laravel×Go e `go vet -tags=nomsgpack ./...` também passaram.
O fluxo disponível é restauração completa em clone vazio, não CDC/delta em banco
ocupado. Repetição com snapshot atual, volume real e topologia operacional ainda
é gate do corte. `rollback_ready:false` permanece intencional.

1. Publicar e validar todas as telas/rotas administrativas no Go, incluindo login
   de gestão, handoff, callbacks HTML/SEO e aprovação de correspondências.
   Permissões/tickets existem; sua existência não equivale à integração das rotas.
2. Completar comandos históricos necessários e ensaiar os fluxos de importação,
   atualização de preços e filas com fixtures das fontes. O gateway preserva
   o serviço TypeScript, não é uma migração das regras dessas integrações para Go.
3. Retorno com snapshot atual e volume real passou em staging local na continuação
   abaixo. Ensaiar freeze, drenagem e reabertura única dos escritores em produção;
   não há CDC ou merge incremental implementado. Preservar backup PG/journals.
4. Snapshot privado atual com mídia foi obtido e verificado. Para o corte, capturar
   estado final após freeze e repetir contagens, permissões e restauração.
5. SSR/SEO e carga de leitura com dados atuais foram executados na continuação
   abaixo. Ainda falta certificar ISR ao longo do tempo, escrita e capacidade
   operacional com carga sustentada.

Os testes verdes demonstram os módulos acima, não certificam os itens pendentes.
Manter Laravel/MySQL disponíveis. Não apontar domínios públicos ou escritores
reais ao Go nesta condição. O corte continua exigindo aprovação explícita.

### Continuação: snapshot atual, paridade, carga e frontend em staging

Captura consistente em 31/10/2026 às 12:12:39 UTC, via transação MySQL read-only:
35 tabelas, 167.533 documentos e 8.402 produtos. Mídia copiada separadamente:
9.318 arquivos, 509.038.277 bytes, todos conferidos por SHA256. Snapshot ID:
`7d5e45748bf921e85854b7c16ae276038a6498a1a5b197d7b94d4d432560a307`.
Dados, código de referência, tokens e arquivos de mídia ficam em diretório
privado ignorado pelo Git. Exportação por streaming evitou dump no disco da origem.
Não houve corte, suspensão de escritores ou alteração de serviços de produção.

Staging local separado: MySQL 8.4.13 (origem 8.4.11), PostgreSQL 18.6, PHP 8.5/FPM,
Redis e Go com binário atual montado. Bancos sem porta publicada, HTTP somente
em loopback, mídia/código de referência montados como somente leitura e escritas
HTTP Go desabilitadas. A cópia original foi carregada integralmente nos dois bancos.

O volume real revelou dois problemas corrigidos: UPDATE redundante de JSON no
importador PG e lookup MySQL que impedia usar índice de PK. A carga PG agora usa
ANALYZE, evita reescrita de texto JSON idêntico e aplica timeout de 5 min somente
na transação de importação; a API conserva 15 s. MySQL usa lookup preparado por
PK e conserva readback exato. DDL com CHARACTER SET redundante na mesma collation
é comparado sem ocultar mudanças reais de charset/default/collation. Uma carga
MySQL com limite inicial de memória insuficiente falhou e foi revertida; a carga
completa posterior passou com 768 MiB por banco.

`current-data-parity-20261031.json`: todos os 8.402 produtos com dados e versões
iguais, cinco consultas adicionais e contagem iguais. `current-load-20261031.json`
e resumo: três rodadas alternadas por concorrência 1/5/10, zero erros. Medianas
RPS Go 11,30/39,81/41,81; Laravel 0,86/1,65/1,63. Ensaio curto em host compartilhado;
poucas amostras PHP não sustentam estimativa confiável de p95/p99. Não certifica
milhões de produtos ou capacidade de produção. Parâmetros em `BENCHMARKS.md`.

`current-frontend-parity-20261031.json`: dez URLs usando cópias privadas do mesmo
standalone Next passaram para status, redirects, texto, canonical, metadados,
JSON-LD e sitemap. O redirect absoluto do produto foi seguido pelo servidor local;
a página canônica e sua repetição mantiveram o conteúdo. Fetch externo
foi bloqueado no processo; ambos acessaram somente os backends locais. Isso não
certifica expiração/revalidação ISR ao longo do tempo nem todos os navegadores.

Suíte completa `test-rollback.mjs --all` repetida após as correções: passou com
`-race`, bancos locais, worker TypeScript, Chrome e referência Laravel. `go vet`
e sintaxe dos scripts Go/Node/PHP passaram. O procedimento de reprodução está
em `backend-go/staging/README.md`.

O retorno com esse volume também passou: outro PostgreSQL foi inicializado vazio
e recebeu o mesmo snapshot. `staging-rehearsal` criou/editou um produto sintético,
excluiu um documento sintético, criou conta/imagem e drenou as invalidações pelo
worker real. Candidato `cc97b3f549cc2b577b1c7277163e450a88735754058eafb2b53a87f35c6c4947`
foi restaurado em outro schema MySQL vazio, com readback exato e mídia verificada.
`current-return-20261031.json` registra 35 contagens confirmadas pelo Laravel:
167.534 documentos, 8.403 produtos, quatro usuários e 9.319 objetos de mídia.
O próprio DocumentStore confirmou hash, edição, exclusão e inteiro acima de 2^53;
o controller serviu a imagem sintética com bytes/MIME/cache corretos. Isso não
certifica login OAuth real nem freeze/reabertura de escritores de produção.

Ocorrência operacional investigada: as duas falhas de CREATE DATABASE por
TEMPLATE coincidiram com órfão de exit code 2 adotado pelo postmaster PID 1 e
recuperação interna, sem OOM/restart do container. O mecanismo foi reproduzido
em fixtures vazias; `init:true` impediu a recuperação. A identidade original do
órfão não foi registrada, portanto o probe é hipótese, não fato estabelecido.
Compose de staging/desenvolvimento corrigido com init e probe tolerante. A
correção foi aplicada ao staging local: clonagem real passou com 167.533
documentos e 8.402 produtos, sem nova recuperação; clone removido e API retomada.
Relatórios `postgres-init-20261031.json` e `postgres-template-20261031.json`.
O retorno principal permanece o ensaio de banco separado/importação lógica.
Isso não certifica a topologia de produção. Os temporários na origem foram
removidos; snapshots, bancos, mídia e relatórios locais foram preservados.

### Continuação: limpeza de ofertas indisponíveis nativa no Go

`internal/offercleanup` e `cmd/offer-cleanup` portam a regra de
`lib/admin-unavailable-cleanup.ts`: oferta válida exige disponibilidade booleana,
URL preenchida e preço numérico positivo; inválida recebe unavailableSince e é
removida após 60 dias. Produto vazio fica despublicado, rascunho não é ativado,
melhor preço é recalculado e produtos mergedInto são ignorados.

A execução usa páginas de 1..200 produtos. Aplicação relê o documento e grava
patch + adminAudit com check de versão na mesma transação. Até cinco tentativas
em conflito; recuperação concorrente de uma oferta impede sua exclusão por
estado antigo. Campos desconhecidos são preservados; journal, projeções e
cache.invalidate usam o caminho transacional já existente. Reexecução não muda
revisões nem duplica auditorias de produtos já reconciliados.

Default é dry run. Aplicação exige `--apply`, WRITES_ENABLED=true e nome exato do
banco. Comando compilado executado somente em simulação no staging do snapshot
atual: 8.402 produtos lidos, zero alterações necessárias, zero ofertas removidas.
Escritas foram exercitadas apenas em schemas isolados de fixtures PostgreSQL.
Nenhuma agenda, endpoint cron ou serviço de produção foi alterado.

Validação: 202 casos diferenciais executando a função TypeScript original,
incluindo limite exato de 60 dias, recuperação, timestamps, preço string/zero,
flags não booleanas e whitespace JS; testes PostgreSQL com -race para dry run,
paginação, auditoria/outbox/projeção, repetição e recuperação concorrente passaram.
Build e go vet do módulo/comando passaram. Aplicação com escritas desabilitadas
foi recusada antes de conectar ao banco.

O ensaio `test-rollback.mjs` também passou com a nova rotina: a fixture recebeu
uma oferta expirada, executou a limpeza no Go, drenou a outbox e passou pelo
retorno das 35 tabelas. MySQL confirmou as auditorias específicas da limpeza;
Laravel confirmou produto despublicado e lista de ofertas vazia após o retorno.
Resultado resumido em `reports/migration/offer-cleanup-20261031.json`.

Limites explícitos: datas de texto fora dos formatos documentados, ofertas
malformadas e nomes/revisões de tipos não suportados interrompem o produto em
vez de presumir coerções. Transações anteriores permanecem e permitem retomada.
A agenda e a rota cron Next ainda usam o caminho anterior; não foram certificados
lease/agendamento distribuído ou todos os coletores por esta implementação.

### Continuação: fila nativa e importação histórica Firebase

A limpeza passou a ter handler `offers.unavailable-cleanup`, habilitado somente
com OFFER_CLEANUP_ENABLED=true e WRITES_ENABLED=true no worker. O comando aceita
`--enqueue --apply` com banco confirmado. O primeiro enqueue fixa o relógio; a
chave diária evita duplicação concorrente. Cada tarefa processa uma página e
enfileira continuação com cursor/chave idempotente. Teste com dois workers cobriu
oito enqueues concorrentes, interrupção depois de gravar/enfileirar, replays,
lease expirado e invalidação HTTP local, sem duplicar auditorias.

Adicionado `cmd/firebase-archive` para o formato original comparacel-firebase-v1.
Verifica manifesto, arquivos NDJSON, contagens e blobs com SHA256, limitando
resolução de paths à raiz do arquivo. Importação aceita apenas banco loopback
`_test` confirmado e schema vazio; inserts estritos e transação impedem sobrescrita
ou perda por duplicatas. Documentos tipados mantêm timestamps, campos desconhecidos
e versões compatíveis com o importador PHP. Contas preservam UID/claims e arquivam
hashes Firebase sem transformá-los em senha Laravel. Conflitos de email bloqueiam
o lote; vínculo Google segue separado, sem consolidação por email.

Verificação de banco usa repeatable read/read-only e confere payload/version,
paths, dados de consulta, projeções, usuários, MIME e bytes de mídia. Replay nunca
reaplica sobre edições posteriores. Números JSON são comparados sem float64.
Cópias são privadas e imutáveis; uma falha SQL pode deixar arquivos já verificados
para inspeção/reuso. O arquivo original permanece preservado. O fluxo não cria
baseline MySQL de retorno nem CDC; o corte atual continua baseado no snapshot SQL.

Arquivo histórico local de 14/10/2026, manifesto SHA256
`45bbdc21556eeb6648b416618956c70c3c678296d89fdee7946d83542e848ffc`,
foi importado e verificado em schema separado: 8.290 documentos, 483 produtos,
duas contas, três entradas de biblioteca e 504 objetos de mídia. O catálogo atual
do staging e a produção permaneceram intactos. Não confundir com o snapshot
atual de 31/10, que contém 8.402 produtos.

Testes locais com -race cobrem arquivo alterado, blob corrompido/symlink externo,
contagens, paths duplicados, conflito de email, rollback integral, replay,
proteção de edições, corrupção de dados de consulta/projeções/usuário/MIME e mídia.
Fixture diferencial executa o importador PHP original em clone MySQL separado e
compara hashes dos documentos e caminhos/SHA da mídia. A suíte completa com
navegador, worker TypeScript e retorno também foi executada após os novos módulos.

O harness `MIGRATION_NATIVE_ARCHIVE=true` compara importação PHP e Go direta com
o mesmo arquivo. Um relógio fixo de ensaio alinha updated_at das contas, já que
ambos os importadores gravam a hora da execução. Nenhum campo da resposta de
contas é omitido ou normalizado para aprovar a comparação.

Comparação direta com o arquivo local concluída: 384 caminhos de coleção,
8.290 documentos e suas versões, filtros/contagens de produtos, envelope completo
das duas contas e 25 amostras públicas de mídia passaram contra Laravel/MySQL.
Todos os 504 arquivos foram conferidos pelo verificador do arquivo/banco. A
suíte completa repetida após o reforço das verificações também passou com -race.
