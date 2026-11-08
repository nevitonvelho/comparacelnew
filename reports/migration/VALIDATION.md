# Auditoria e primeira API paralela — 30/10/2026

> Registro da primeira etapa. A continuação e os resultados mais recentes estão em
> [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). As pendências deste registro
> devem ser lidas junto desse relatório atualizado.

Estado: núcleo funcional local; migração completa **pendente**. Produção não foi
acessada nem alterada nesta etapa. Nenhum arquivo Laravel foi removido ou editado;
nenhum arquivo do frontend Next.js foi alterado nesta etapa. O screenshot não é
evidência de equivalência SSR: essa comparação ainda precisa de staging/dados iguais.

## Diagnóstico e decisões

- O contrato principal é documental, compatível com Firestore. `DocumentStore.php`
  concentra queries/checks/gravações; ofertas e especificações permanecem JSON.
  Inventário de fontes e hashes em `source-inventory.json`; rotas em
  `laravel-routes.json`; matriz funcional no `MIGRATION_PLAN.md`.
- SHA256 depende do texto MySQL, não apenas do conteúdo JSON. O PG armazena
  `payload_raw`, JSONB e projeção de consulta separadamente. Snapshot não reserializa
  documentos; gravações usam serialização compatível com MySQL nos casos testados.
- O lock global MySQL foi substituído no módulo paralelo por locks transacionais
  por coleção/group, ordenados, e constraints. Produto continua sendo coleção
  serializada para impedir phantoms dos checks. Não há alegação de escala ilimitada.
- Projeções de oferta/spec são propostas com source_version e JSON residual;
  dependem de medição antes de backfill/habilitação. Não há consolidação automática
  de produtos ou mudança de IDs, slugs, metadados ou links afiliados.

## Alterações e finalidade

| Arquivos / diretório | Resultado |
| --- | --- |
| `MIGRATION_PLAN.md`, inventários | Diagnóstico, funcionalidades reais, fases, riscos e gates |
| `backend-go/cmd`, `internal/config`, `internal/database` | API/worker/migrate/snapshot, pool, timeout, shutdown e SQL gerado |
| `internal/documents`, `queries`, `migrations` | Núcleo documental, schema compatível, transações e journal |
| `internal/httpapi`, `internal/media` | Contratos internos, token, rate limit, saúde, métricas e imagens |
| `internal/snapshot` | Carga SELECT-only, manifesto, arquivo completo de células base64, validação e replay seguro |
| `internal/jobs` | Infraestrutura de leases, retries e idempotência; importadores ainda não ligados |
| `tests`, `scripts/test-contracts.mjs` | Laravel real isolado contra Go/PG; fixtures sem APIs externas |
| `Dockerfile`, `compose*.yaml`, README e docs | Execução paralela local, instruções, rollback e benchmark pendente |

## Verificações executadas

Ambiente local: Go 1.27.3, Gin 1.12.0, pgx 5.11.0, sqlc 1.31.1,
PostgreSQL 18.6, Redis 8.2.3 e MySQL 8.4. Laravel/PHP existentes, copiados para
bootstrap temporário com vendor compartilhado somente para leitura.

| Verificação | Resultado observado |
| --- | --- |
| `go test -tags=nomsgpack ./...` | Passou |
| `go test -race -tags=nomsgpack,integration ./...` | Passou |
| Suíte documental ampliada com `-race -v` | 8 testes passaram: valores/validação, SQL parametrizado, lote atômico, concorrência, phantom, independência de coleções e jobs |
| 16 criações concorrentes / 16 updates com mesma versão | Um vencedor em cada disputa; demais conflitam |
| Jobs: chave idempotente, payload divergente, 16 claims, lease antigo | Deduplicação, rejeição de payload conflitante, um claim e ACK antigo rejeitado |
| `node scripts/test-contracts.mjs` | 27 cenários passaram comparando status/corpo completos, sem remover versões |
| Snapshot fixture | 35 tabelas exportadas, importadas e revalidadas; replay sem sobrescrita |
| `go vet -tags=nomsgpack ./...` | Passou |
| `sqlc generate` e gofmt | Executados com sucesso |
| `docker compose --profile app build api` | Imagem construída; binários api/worker/migrate/snapshot |
| Migrate e API Docker local em 127.0.0.1:18080 | Liveness/readiness 200, get de ausente compatível, commit bloqueado 503, token ausente 401 |

Detalhes do smoke HTTP em `local-api-smoke.json`. Testes usam bancos/schemas
dedicados e dados sintéticos. A maioria das 35 tabelas do snapshot fixture está
vazia: a carga não valida dados reais, usuários completos ou todas as variantes
históricas de schema. Arquivo de mídia real não foi copiado.

Contratos cobertos: get/máscaras/ausentes/duplicados, Unicode, inteiros grandes,
objetos/arrays vazios/null/timestamps, filtros, ordem textual, cursor, contagem,
coleção desconhecida, collection group, token, create/update/merge/delete,
conflito otimista/lote, mapa de imagens e upload idempotente/hash/URL.

## Bloqueios que permanecem

1. Auth Google/Firebase, sessões/CSRF/PKCE/nonce, permissões e painel não migrados.
2. Matching nativo e atualização de suas projeções após commit Go estão pendentes;
   habilitar escrita de catálogo em produção seria inseguro.
3. Importadores e regras TS continuam existentes; fila preparada não equivale a
   Amazon/Awin migrados. Publicação de outbox e invalidação automática pendentes.
4. Compatibilidade ainda não exaustiva: erros de validação, coerções/tipos,
   extremos numéricos, campos projetados divergentes/ausentes, collation MySQL,
   filtros complexos de coleções sem projeção e todas as rotas essenciais precisam
   de fixtures adicionais. Não há autorização para diferenças silenciosas.
5. Snapshot não é CDC, backup completo de mídia ou migração final. Faltam ensaio
   de dados representativos, todas as referências históricas, sincronização e
   replay de rollback depois de escrita PG. Importação única grande precisa de
   medição antes de promessa para milhões de linhas.
6. Carga k6 comparativa, p50/p95/p99, CPU/RAM e planos SQL: **não executados**.
   Script e metodologia em `backend-go/docs/BENCHMARKS.md`; sem números inventados.
7. SSR/ISR/HTML/SEO comparativos não executados; frontend preservado integralmente
   nesta implementação. Nada foi apontado para a API Go em produção.

Próximo módulo prioritário: ampliar contratos com fixtures de produção sanitizadas
em clone e migrar identidade/autorização, seguido de matching antes de qualquer
escrita de catálogo. Corte e retirada do Laravel continuam bloqueados pelos gates
do plano e dependem de aprovação explícita.
