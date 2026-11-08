# Ensaio privado com snapshot atual

Este Compose cria um ambiente local separado dos containers de desenvolvimento.
Os bancos ficam na rede interna; somente Nginx publica HTTP em 127.0.0.1:28080
(Go) e :28081 (Laravel/PHP-FPM). Não há configuração de domínio de produção.

Configure um arquivo privado, fora de Git, com:

```dotenv
STAGING_PRIVATE_DIR=/caminho/privado/staging
STAGING_VENDOR_DIR=/caminho/local/laravel/vendor
STAGING_MEDIA_DIR=/caminho/privado/midia-verificada
STAGING_SERVICE_TOKEN=TOKEN_ALEATORIO_PRIVADO_DE_40_OU_MAIS_BYTES
```

Use permissão 0600 para esse arquivo e 0700 para dados/exportações. Os diretórios
`api`, `bin`, `mysql` e `postgres` ficam dentro de `STAGING_PRIVATE_DIR`. `api`
contém o release Laravel sem `.env`, sem caches e sem storage; `vendor` precisa
corresponder ao mesmo `composer.lock`. Prepare os diretórios vazios `vendor`,
`bootstrap/cache`, `storage/framework`, `storage/logs` e `storage/app/private`
antes de montar o código como somente leitura. A imagem usa UID/GID 1000.

`bin` deve conter os executáveis Go atuais `api`, `migrate` e `snapshot` (CGO=0).
O serviço Go usa o runtime de `comparacel-go-dev-api:latest`, mas executa o binário
montado atual. Não tratar a imagem antiga como evidência de código atualizado.

## Dados

`snapshot --mode=export-archive` emite o ZIP diretamente no stdout, usando
transação MySQL repeatable read/read-only. Diagnóstico vai para stderr. O runner
`../scripts/export-source-private.php` mantém credenciais no processo da origem;
nenhum dump SQL é gravado no servidor. `extract-archive` cria destino privado novo
e verifica contagens/checksums. Não imprimir arquivos NDJSON ou tokens em logs.

`export-media-archive` recebe somente a tabela `firebase_storage_objects.ndjson`
do snapshot e a raiz local da origem. Verifica paths/tamanhos/SHA256 enquanto
transmite os arquivos. `extract-media-archive --source-snapshot=...` verifica a
mídia extraída contra o snapshot SQL. Os arquivos são privados, sem overwrite.

Os bancos não têm porta no host. Com containers auxiliares no namespace de cada
banco (`--network container:comparacel-go-staging-mysql-1` ou `...-postgres-1`),
use DSNs loopback e banco `comparacel_stage_test`:

- `migrate --apply --database=comparacel_stage_test` no PG vazio.
- `snapshot --mode=import ... --source-timezone=UTC --apply` no PG confirmado.
- `snapshot --mode=prepare-mysql-clone ... --apply` no schema MySQL vazio.
- `snapshot --mode=load-mysql-clone ... --source-timezone=UTC --apply` para o
  snapshot original. Esse modo não aceita candidato de rollback PG; o modo
  `restore-mysql` conserva seus gates obrigatórios de mídia/fila.

`load-mysql-clone` sem `--media-root` certifica apenas a carga SQL. Verifique a
mídia separadamente. UTC precisa ser comprovado na origem. A preparação executa
somente o CREATE TABLE validado de um snapshot confiável e recusa schema ocupado;
DDL MySQL não é transacional. A carga de linhas é transacional e não sobrescreve.

O importador PG usa estatísticas recém-coletadas e evita UPDATE de JSON textual
idêntico. Seu timeout de statement é 5 minutos via SET LOCAL; a API mantém 15s.
O restaurador MySQL usa statements preparados e lookup de PK indexado, seguido
de readback exato. JSON documental nunca é normalizado para aprovar divergência.

## Paridade, carga e SSR

Na raiz do repositório, com os serviços já iniciados e o snapshot carregado:

```sh
node backend-go/scripts/run-staging-check.mjs parity \
  /caminho/privado/staging.env /caminho/privado/snapshot /caminho/relatorio-paridade.json
node backend-go/scripts/run-staging-check.mjs benchmark \
  /caminho/privado/staging.env /caminho/privado/snapshot /caminho/relatorio-carga.json
node backend-go/scripts/run-staging-check.mjs frontend \
  /caminho/privado/staging.env /caminho/privado/snapshot /caminho/relatorio-frontend.json
```

Paridade percorre todos os produtos em batches de 200 e compara dados/versões,
consultas e contagem. Carga usa o mesmo get/query50/count, VUs 1/5/10, warmup,
cadência 100ms e três rodadas com ordem alternada. APIs: 2 CPUs/256 MiB e duas
conexões; bancos: 2 CPUs/768 MiB e buffers 64 MiB. `docker stats` acompanha CPU e
memória. O host é compartilhado: resultados locais não certificam capacidade de
produção nem escala para milhões de produtos.

SSR usa duas cópias privadas do mesmo standalone, exclui `.env` e cache de dados,
invalida o catálogo e compara conteúdo/metadados/canonical/JSON-LD/sitemap e
redirects. O preload bloqueia fetch externo e exige tráfego no backend local.
Logs/diffs ficam privados; relatórios não incluem tokens ou documentos pessoais.

## Retorno com alterações no Go

Use outro PostgreSQL, inicializado vazio como `comparacel_return_test`, sem
clientes HTTP/escritores. Aplique `migrate` e importe novamente o mesmo snapshot
original. Não reutilize o banco da comparação nem copie seus arquivos enquanto
estiver em execução. No ensaio de 31/10, tentativas de CREATE DATABASE por TEMPLATE
reiniciaram o PostgreSQL local; o procedimento usado para o retorno foi um novo
container e importação lógica verificada. A investigação posterior encontrou
`untracked child process ... exit code 2`, seguido de recuperação interna, sem
OOM ou reinício do container. O mecanismo foi reproduzido em dois bancos vazios:
PostgreSQL como PID 1 adotou o órfão e reinicializou; `init:true` impediu isso.
A identidade do processo original não foi registrada; a participação do probe
é uma inferência, não uma identificação comprovada.

O compose agora usa `init:true` e probe direto, com timeout interno de 10s e
externo de 15s. A correção foi aplicada ao staging local preservando o volume.
A clonagem real por TEMPLATE passou depois dela: 167.533 documentos e 8.402
produtos iguais à origem, sem nova recuperação; o clone foi removido e a API
local retomada. Isso não certifica a topologia de produção nem substitui o
ensaio de retorno por importação lógica. Evidências na raiz:
`reports/migration/postgres-{init,template}-20261031.json`.

Para repetir somente a reprodução com containers novos, sem rede/volumes:

```sh
node backend-go/scripts/test-postgres-init.mjs
```

O uso de init segue a [documentação do Docker](https://docs.docker.com/reference/compose-file/services/#init).
O tratamento de órfão com status anormal está no
[postmaster do PostgreSQL](https://github.com/postgres/postgres/blob/REL_18_STABLE/src/backend/postmaster/postmaster.c).

Compile `cmd/staging-rehearsal` e execute no namespace desse banco com DSN
loopback. O comando exige o nome `comparacel_return_test`; default é dry run:

```sh
staging-rehearsal --baseline=ID_DO_SNAPSHOT_VERIFICADO \
  --source-media=/midia-original-somente-leitura \
  --media-root=/nova-raiz-privada-existente \
  --directory=/novo-candidato-privado --apply
```

Ele copia a mídia original, cria/edita/exclui somente fixtures nomeadas, cria
uma conta e imagem sintéticas, drena o worker de invalidação em HTTP local e
exporta o candidato completo. Não executar no banco usado pelo frontend.
Prepare outro schema MySQL vazio `comparacel_return_test` com
`prepare-mysql-clone`; use `restore-mysql` com candidato, fuso confirmado e nova
raiz de mídia. Esse fluxo conserva todos os gates de retorno e o readback exato.

`scripts/verify-staging-return.php` roda via CLI na imagem PHP do staging, com
código/vendor correspondentes ao release, banco loopback `comparacel_return_test`
e APP_ENV=testing. Monte o candidato em `/return` e a mídia restaurada no disco
local Laravel. Usa transação read-only para conferir contagens das 35 tabelas,
produto criado/editado/excluído, inteiro acima de 2^53, hash documental, conta
sintética e bytes/MIME/cache da imagem servida pelo controller Laravel.
O JSON de saída contém somente contagens e indicadores da verificação.

Com Docker local e as montagens acima disponíveis, o runner prepara o CLI:

```sh
node backend-go/scripts/verify-staging-return.mjs \
  /caminho/privado/staging.env /caminho/privado/candidato \
  /caminho/privado/midia-restaurada /caminho/relatorio-retorno.json
```

O ambiente não resolve freeze/CDC, disponibilidade de fornecedores ou o gate de
produção. Não iniciar cron/coletor duplicado. Preservar backups, arquivos e
journals. Um snapshot corrente continua sendo um ponto consistente no passado,
não sincronização contínua com a origem que segue recebendo escritas.
