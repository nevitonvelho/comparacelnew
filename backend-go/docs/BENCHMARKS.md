# Estado das medições

Benchmark comparativo Laravel × Go executado em staging local em 31/10/2026,
com snapshot consistente das 12:12:39 UTC: 8.402 produtos, 167.533 documentos,
35 tabelas e mídia verificada separadamente. A paridade HTTP dos dados e versões
dos 8.402 produtos passou antes da carga.

Mediana de requisições por segundo das três rodadas por configuração:

| Usuários simultâneos | Laravel/PHP-FPM | Go | Erros em ambos |
| --- | ---: | ---: | ---: |
| 1 | 0,86 | 11,30 | 0 |
| 5 | 1,65 | 39,81 | 0 |
| 10 | 1,63 | 41,81 | 0 |

Perfil: get/query de 50/count, cadência de 100 ms, cache aquecido, 2 s de warmup
e 8 s de medição por rodada, ordem alternada. APIs com 2 CPUs, 256 MiB e duas
conexões; bancos com 2 CPUs, 768 MiB e buffers de 64 MiB. PHP 8.5/FPM com dois
processos, MySQL 8.4.13, PostgreSQL 18.6. O pico de memória observado da API foi
38,14 MiB no PHP e 27,57 MiB no Go; CPU também foi coletada nos relatórios.

As rodadas são curtas e o host é compartilhado. As consultas PHP tiveram somente
3/7/10 amostras por rodada conforme a concorrência; seus p95 não estimam caudas
com confiança. Estes números descrevem o ensaio e não certificam capacidade de
produção, p99, escrita, integrações externas ou milhões de produtos. Não usar
tempos de SSR ou testes funcionais como resultados adicionais de carga.

Resultados e parâmetros completos: `reports/migration/current-load-20261031.json`
e `current-load-summary-20261031.json` na raiz do repositório. Reprodução com
snapshot/token privados: [staging/README.md](../staging/README.md), comandos
`run-staging-check.mjs parity` e `benchmark`.

A API expõe histograma Prometheus `comparacel_http_duration_seconds` com buckets
fixos e sem labels de IDs/URLs, além de heap/goroutines/pool e contadores. O acesso
é privado em `/api/v1/internal/metrics`. O histograma permite medir distribuição
no ensaio; sua presença não é resultado de benchmark. Inclui todas as rotas HTTP.

O script `tests/load/read.js` oferece o mesmo perfil HTTP interno para qualquer
uma das duas APIs. Executar somente em staging isolado, com o mesmo snapshot,
hardware, versão do frontend, cache desabilitado, pool/conexões e orçamento de CPU.
Use token de fixture e IDs existentes. Não executar contra produção.

```sh
LOAD_BASE_URL=http://127.0.0.1:18080 LOAD_TOKEN=TOKEN_DE_FIXTURE \
LOAD_PRODUCT_ID=a LOAD_VUS=10 LOAD_DURATION=60s \
k6 run --summary-export=/tmp/go-k6.json tests/load/read.js
```

Repetir com Laravel isolado e mesmas configurações; alternar ordem e repetir
após warmup. Guardar p50/p95/p99, RPS, erros, dataset e comandos reais, versão e
limites de containers, conexões, `docker stats`, CPU/RAM por processo e plano/tempo
de consultas PG (`EXPLAIN ANALYZE` em clone, pg_stat_statements se habilitado).
Não comparar Laravel sem cache com Go aquecido, nem incluir escrita real de preços
num ensaio de leitura. Perfil de commits e importações depende de módulo validado
e fixture descartável; ainda não está pronto.
