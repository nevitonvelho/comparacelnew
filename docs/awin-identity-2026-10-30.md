# Validação conservadora de identidade Awin — 30/10/2026

Implementação autorizada após a auditoria `seo-audit-2026-10-30.md`, seguida de publicação autorizada registrada ao final. Não houve alteração de vínculos existentes, fusão, mudança de slug ou gravação de catálogo.

## Comportamento

Antes, a sugestão Awin considerava um EAN de 8–14 dígitos ou marca + código/modelo como prova exata sem conferir variante. A importação de uma oferta confirmava revisão e preço, mas não repetia a comparação de identidade.

Agora, a recuperação local reúne candidatos por GTIN com checksum e normalização para 14 dígitos, MPN, modelo ou nome completo. Esses critérios só recuperam candidatos. `lib/awin-identity.ts` consulta o novo endpoint privado Laravel `POST /api/v1/internal/catalog-match-awin`, em lotes de até 100 pares. O endpoint lê a ficha atual e usa `ProductIdentity` e `ProductComparator::compare`, os mesmos componentes do motor conservador do catálogo. Não usa a regra mais permissiva de associação de ofertas por família/título e não confia em vínculos históricos como prova de variante.

O adaptador `AwinIdentity` mantém conflitos e exige atributos relevantes conhecidos. Um GTIN válido não elimina conflito de armazenamento, RAM, cor, voltagem, condição ou geração explicitamente diferente. Atributos presentes só de um lado e campos críticos exigidos pelo comparador, mesmo ausentes dos dois lados, permanecem para revisão. GTIN inválido informado, identificadores ambíguos, modelos sem interseção e fichas agrupadas também impedem o selo exato. O limite de evidência configurado no backend é respeitado. Não se infere RAM, capacidade, cor ou fabricante ausente.

`model_number` do feed é mantido em `model`, separado do campo `mpn`. Rascunhos preservam os dois rótulos. Busca e sugestões auxiliares continuam recebendo ambos. Identificadores antigos de catálogo são interpretados conforme seu rótulo, sem reescrever dados históricos.

Antes de gravar uma oferta de feed, `requireAwinIdentity` repete a consulta e exige a mesma revisão lida pela importação. Isso vale tanto para uma associação individual quanto para o lote com token assinado. Se o backend não responder, responder com dados inconsistentes ou não confirmar a identidade, a associação não chega ao `saveAdminProduct`. Um anúncio já mapeado para outra ficha é recusado. Os controles existentes de confirmação, revisão transacional, preço, feed recente, permissão, afiliado e histórico permanecem.

Na análise de lote, a revisão usada para assinar o token deve ser a mesma efetivamente analisada. Conjuntos de candidatos truncados não podem parecer únicos/exatos. A contagem de anúncios sem correspondência foi corrigida para não subtrair os candidatos únicos duas vezes. O relatório de duplicatas continua sendo uma lista de candidatos para revisão, sem consolidar produtos.

## Somente leitura e limites

O novo endpoint não chama `ProductMatchingService::decide`: isso criaria registros de decisão/revisão. Ele usa somente `MatchingRepository::product` e o comparador puro. Não grava produtos, ofertas, mapeamentos, filas de revisão ou histórico. Não precisa de migração de banco, OpenSearch ou serviço de IA.

“Pendente de revisão” aqui significa associação recusada com motivos retornados ao administrador; não cria automaticamente uma entrada na fila Laravel existente. A revisão humana deve confirmar os atributos na fonte e corrigir a ficha/anúncio quando houver evidência. O botão de confirmação não substitui a identidade. Famílias que misturam variantes exigem um desenho próprio por variante antes de automatizar novas associações desse fluxo.

Nenhum lote de produção foi reavaliado: o endpoint ainda não foi publicado. Os testes usam fixtures e um repositório simulado. O sincronizador de preços dos vínculos existentes não foi alterado; ele não cria novas associações. A geração manual de link Awin, que não recebe uma identidade de feed, continua com o fluxo anterior e não passa a alegar equivalência automática.

## Arquivos

| Área | Arquivos |
| --- | --- |
| Captura/identidade | `lib/awin-feed-model.ts`, `lib/awin-identity.ts`, `lib/awin-match.ts` |
| Gravação e análise | `lib/awin-feed-store.ts`, `app/api/admin/awin/feed/route.ts` |
| Preservação do modelo em sugestões auxiliares | `lib/awin-rag.ts` |
| Backend no overlay implantável | `deploy/laravel-admin/app/Support/CatalogMatching/AwinIdentity.php`, `deploy/laravel-admin/app/Http/Controllers/CatalogMatchController.php`, `deploy/laravel-admin/routes/api.php` |
| Testes | `tests/awin-identity.test.mjs`, `tests/awin.test.mjs`, `deploy/laravel-admin/tests/Unit/AwinIdentityTest.php`, `deploy/laravel-admin/tests/Feature/AwinIdentityEndpointTest.php`, `scripts/test-awin-identity-php.mjs` |

## Validação

- `node scripts/test-awin-identity-php.mjs`: 18 testes unitários / 66 asserções e 2 testes de endpoint / 12 asserções aprovados. O script usa as dependências instaladas do backend em `../backcomparacel` (ou caminho passado como argumento), aplicação temporária sem cópia de `.env`, sessão/cache em memória e repositório simulado. Não modifica o projeto backend separado nem conecta à base real.
- Testes Node de identidade, parser Awin, sincronização, extração de especificações, idempotência e verificação de ofertas da extensão: aprovados. Casos cobrem lote de 101 verificações, GTIN inválido e zeros iniciais, variantes, modelos separados de MPN, múltiplos candidatos, revisão alterada, backend indisponível/resposta inválida, recusa antes de salvar e preservação de ofertas/identidade/histórico da associação válida.
- Suíte Node geral: 69/70 arquivos aprovados no sandbox. O arquivo `admin-integrations.test.mjs`, que abre servidores locais, passou separadamente fora do sandbox em seus quatro casos.
- Build de produção Webpack: aprovado; 63/63 páginas geradas, com checagem TypeScript aprovada. Lint focado e TypeScript independente também aprovados. Erros globais de lint fora deste escopo constam da auditoria anterior.

## Ordem de futura publicação

1. Incorporar os três arquivos de backend do overlay ao projeto Laravel completo e validar o endpoint privado com autenticação de serviço. Não publicar rotas privadas sem a verificação do token.
2. Publicar o frontend/worker que usa a validação. Se essa ordem for invertida, a análise com candidatos e as novas associações de feed falharão de forma conservadora por endpoint ausente.
3. Fazer análise de um feed em modo leitura, revisar conflitos/atributos ausentes e verificar uma associação autorizada. Não executar lote ou fusão em nome desta tarefa.
4. Em rollback, preservar primeiro o bloqueio de novas associações. Retornar o frontend antigo também restaura a regra antiga de identificação; não usar isso como autorização para vincular variantes sem revisão.

Na etapa de implementação, o backend separado local não foi modificado. A publicação foi autorizada posteriormente pelo proprietário e está registrada abaixo.

## Publicação autorizada — 30/10/2026, noite na Bahia

API, frontend e worker de integrações publicados em `20261030-awin-identity`. BUILD_ID do Next: `A7eCoIU8Vgh_kFqerHGhQ`. Versões anteriores preservadas: API `20261028-blog-categories`, frontend `20261029-seo-catalog` e worker `20261028-gigantec`.

Os pacotes excluíram arquivos `.env*`. As versões foram preparadas separadamente; a API recebeu apenas os três arquivos de implementação, mantendo dependências, configurações privadas e armazenamento compartilhado existentes. O parser, comparador e repositório de identidade ativos foram conferidos por SHA256 e são idênticos aos usados nos testes locais. Não houve migração, alteração de dados de catálogo, DNS, Nginx ou credenciais.

A API passou no teste CLI antes da ativação e no HTTPS depois dela: acesso sem token 401, lote inválido 422, comparação autenticada 200 e marca divergente recusada. Frontend e worker passaram em portas privadas antes da troca. Depois da ativação, home/categoria/API/login retornaram 200; a saúde do worker exigiu token e as rotas Awin continuaram exigindo sessão de usuário. Invalidação de cache autenticada aprovada. Serviços ativos e zero reinícios automáticos; timers de Awin, busca e limpeza de cache continuaram ativos.

Uma amostra real de 20 anúncios do feed KaBuM `46967` foi analisada somente em leitura: quatro com candidato exato, oito para revisão e oito sem candidato. O processo bloqueou ações de gravação no adaptador; zero vínculos ou ofertas foram gravados. Esses resultados não são estimativas para o feed completo e não autorizam associação automática dos candidatos.

As 15 verificações HTTP/HTML de SEO e os testes Chrome passaram no domínio público, incluindo categoria/produto/comparação visíveis sem JavaScript, canonical, paginação, redirecionamentos, 404, proteção da ficha em revisão e carregamento do catálogo após interação. A conferência encontrou 7.692 produtos públicos naquele momento; importações e atualização de ofertas podem alterar essa quantidade independentemente da publicação. Sitemap com página 2 de celulares, sem URLs duplicadas nem aliases `/pagina/1`. A home também recebeu os metadados comerciais preparados na auditoria.

Evidências, capturas, hashes e versões anteriores: `reports/seo-2026-10-30/results.json` e `reports/seo-2026-10-30/publication.json`. Pacotes e estado de retorno privados preservados no servidor em `/root/comparacel-awin-release-20261030/`; cada aplicação mantém a versão anterior em seu diretório `releases`. Prévia encerrada após os testes. O backend separado local continua sem alterações desta publicação.
