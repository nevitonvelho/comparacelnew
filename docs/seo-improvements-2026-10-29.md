# SEO do catálogo e das comparações — 29/10/2026

## Arquitetura e evidências

O frontend público é Next.js 16.4.3. `getAdminDatabase()` e `getAdminBucket()`, apesar dos nomes herdados do Firebase, delegam ao Laravel/MySQL (`lib/firebase/admin.ts`, `lib/laravel-database.ts`, `lib/laravel-api.ts`, `lib/laravel-storage.ts`). O servidor chama `/api/v1/internal/*` com token privado e `cache: no-store`; o navegador não recebe esse token. As leituras públicas usam o Data Cache do Next por 1.800 segundos e a tag `public-catalog`. Importações e atualizações invalidam a tag, as páginas e o sitemap. OpenSearch atende à busca e à recuperação de candidatos; não é a fonte dos preços.

Antes da alteração, o HTML público de `/celulares` tinha nove cards de uma amostra global, embora o catálogo consultado tivesse 129 celulares. A API de catálogo público retornou aproximadamente 7,3 MB (7.303.690 bytes), baixados também em páginas que já recebiam a ficha completa pelo servidor. Produtos inexistentes e pares inexistentes já retornavam 404 nos exemplos consultados; `/comparacoes` já retornava 308 para `/comunidade`. Esses comportamentos foram preservados.

Os números do Search Console usados como contexto são os fornecidos pelo proprietário. Não foram estimados volumes, tráfego ou posições novos. A busca por `ai88001`, também tolerando espaços/hífens, não encontrou correspondência em 8.402 registros, incluindo ID, nome e especificações de produtos inativos. A associação histórica deve ser conferida no Search Console em Consulta → Páginas; não foi atribuída a um produto por semelhança.

## Correções

- O layout público aguarda as leituras compartilhadas e entrega o conteúdo principal visível. Foram removidos os limites de carregamento que deixavam categoria, catálogo, marca, produto e comparação ocultos até um script de revelação do React. O teste sem JavaScript verifica visibilidade, não apenas a presença de texto no arquivo HTML.
- Categorias entregam 24 produtos por página no HTML, links rastreáveis de paginação, canonical próprio em `/celulares/pagina/2` etc. e 404 para paginação impossível. Página 1 mantém a URL existente; links de celulares com `?page=2` recebem redirecionamento 308 para a página correspondente. Os filtros continuam disponíveis, mas a listagem inicial independe de JavaScript.
- `/celulares` concentra a intenção de comparar celulares: título/H1 descritivos, orientações sobre versões, tela, câmeras, bateria e condições de preço. As demais categorias têm listagens próprias. `/comparar` é o construtor; `/comunidade` é a descoberta de comparações visitadas. O redirecionamento histórico `/comparacoes` permanece.
- `/catalogo?categoria=...` sem outros filtros redireciona à categoria cadastrada. Busca e filtro por loja continuam com `noindex,follow`; parâmetros de rastreamento não viram canônicos nem entram no sitemap.
- Comparações mostram os dois modelos no título e no H1. O resumo usa somente diferenças em campos preenchidos nos dois produtos. Informações ausentes não contam como diferenças ou vantagens. Destaques numéricos exigem valores finitos, unidades compatíveis e critério explícito; unidades distintas não são convertidas silenciosamente para declarar um vencedor.
- Campos repetidos com o mesmo slug são considerados ambíguos na comparação. Campos importados sob seções diferentes podem ser alinhados pelo slug estável.
- Comparações com dados insuficientes, produtos de tipos diferentes na mesma categoria ampla, identidade equivalente ou modelo pendente de revisão recebem `noindex,follow` e não entram no sitemap. O limite é conservador: duas características compartilhadas e ao menos uma diferença conhecida. As URLs continuam acessíveis; nenhuma comparação foi criada ou apagada na base.
- Pares invertidos redirecionam 308 antes do streaming, preservando parâmetros. Aliases de produtos são resolvidos para o par canônico, impedindo comparação de uma ficha com ela mesma por aliases diferentes. O sitemap usa a mesma elegibilidade e deduplica pares canônicos.
- Fichas públicas permanecem acessíveis quando ficam temporariamente sem ofertas, inclusive em URLs encurtadas. Não mostram preço antigo como disponível nem inventam ofertas no JSON-LD. Rascunhos continuam privados.
- `Product`/`AggregateOffer` usam as mesmas ofertas válidas que os botões públicos. Destinos inválidos, preços não finitos e ofertas indisponíveis são excluídos. Características adicionais vêm das especificações visíveis e reconciliadas. GTIN validado, separação de famílias/variantes, ausência de avaliações inventadas e `BreadcrumbList` foram preservados.
- A paginação usa rotas estáticas/ISR próprias. O teste encontrou resposta 200 em paginação inexistente quando implementada com `searchParams`; essa implementação foi substituída por rotas `/categoria/pagina/N`, cuja validação exige 404 real. Não foi necessário desabilitar o streaming de metadata globalmente.
- Em produtos e comparações individuais, o catálogo completo deixa de ser baixado automaticamente. Fichas/candidatos já fornecidos pelo servidor alimentam a seleção; interação e sessões com seleção existente ainda podem carregar o catálogo. Medianas de preço por categoria são fornecidas pelo servidor para não calcular o índice sobre uma amostra incompleta. Não foi ampliado o TTL de preços ou disponibilidade.
- Nomes agrupados perdem somente parênteses vazios e pontuação solta; nenhuma capacidade ou variante é inferida para completar o nome. Títulos deixam de cortar o sufixo de uma capacidade no meio do token. A promessa genérica de fichas “completas” foi substituída por especificações cadastradas.

## Dados que exigem cautela

Uma comparação real revelou `196 g` e `196 Quilogramas` no mesmo celular Galaxy A37. `reconcilePublicSpecs` omite declarações contraditórias de peso, RAM, armazenamento e capacidade de bateria, mostra aviso e preserva o dado bruto no backend. Declarações equivalentes como `196 g` e `0,196 kg` não são omitidas; peso da embalagem não é confundido com peso do produto. Não foi escolhido um dos valores como correto nem inventada uma conversão reparadora.

A ficha `apple-iphone-17e-de-256-gb-preto` está cadastrada atualmente como “Apple iPhone 18 Pro de 256 GB — Preto”, com especificações do modelo atual. O endereço histórico identifica outra geração. Sem confirmação da origem, não houve renomeação, reatribuição de ofertas nem alteração destrutiva: a proteção pública mantém a URL com aviso de identificação em revisão, `noindex,follow`, sem Product JSON-LD nem exposição das especificações/ofertas, e exclui a ficha das listagens. Comparações associadas ficam suspensas e fora do sitemap. A proteção compara gerações nomeadas explícitas; alterações de capacidade/cor e pontuação de modelos de TV não são tratadas como conflito. Esse registro precisa de conferência humana no anúncio e no fabricante antes de restaurar sua apresentação normal.

## Arquivos desta alteração

| Área | Arquivos |
| --- | --- |
| Categorias | `app/celulares/page.tsx`, `app/[category]/page.tsx`, `app/[category]/pagina/[page]/page.tsx`, `app/components/category-landing.tsx`, `lib/category-landing.ts`, `app/components/catalog.tsx`, `app/catalogo/page.tsx` |
| Comparações e navegação | `app/comparar/[slug]/page.tsx`, `app/components/comparison.tsx`, `app/components/comparison-board.tsx`, `lib/comparison-quality.ts`, `app/comunidade/page.tsx`, `app/components/community.tsx`, `proxy.ts`, `app/sitemap.ts` |
| Produto e qualidade | `lib/product-model.ts`, `lib/product-data.ts`, `lib/product-family.ts`, `lib/product-quality.ts`, `lib/spec-quality.ts`, `lib/product-offers.ts`, `lib/server-product.ts`, `app/produto/[slug]/page.tsx`, `app/components/product-detail.tsx`, `lib/seo.ts` |
| Carregamento e cache | `app/components/catalog-provider.tsx`, `app/components/product-score.tsx`, `app/layout.tsx`, `lib/server-comparison-candidates.ts`, `app/page.tsx`, `lib/server-catalog.ts` |
| Verificação | `scripts/check-seo-rendering.mjs`, `tests/seo-quality.test.mjs`, `tests/server-product-seo.test.mjs`, `tests/seo.test.mjs`, `tests/seo-sitemap.test.mjs`, `tests/product-url-proxy.test.mjs` |

Removidos também os arquivos de loading de `app/`, `app/celulares/`, `app/[category]/`, `app/catalogo/`, `app/marca/[slug]/`, `app/comparar/` e `app/produto/[slug]/`. Skeletons dos fluxos privados e indicadores de carregamento por interação continuam disponíveis.

O repositório já continha muitas alterações anteriores. A tabela identifica o escopo desta tarefa; não representa todo o `git diff` pendente.

## Validação

A validação usa a versão compilada, dados reais em leitura e o Chrome com estatísticas de visita simuladas corretamente, sem inflar métricas. `scripts/check-seo-rendering.mjs` passou nas 15 verificações HTTP/HTML e no Chrome, incluindo visibilidade real com JavaScript desativado em categoria, produto e comparação, ausência de overflow horizontal em 390 px e carregamento do catálogo completo somente após interação na ficha. Resultados e capturas em `reports/seo-2026-10-29/`. O catálogo público validado tem 7.699 fichas elegíveis, após excluir a ficha com identidade pendente.

Build Webpack de produção e TypeScript passaram. A suíte geral passou em 68 arquivos no sandbox; o único arquivo restante exige abertura de servidor HTTP local e seus quatro casos passaram fora do sandbox. O lint focado não tem erros; resta um aviso preexistente de variável não utilizada em `lib/product-family.ts:19`. O lint global foi executado e encontrou 29 erros anteriores em código de terceiros do Editor.js, `lib/catalog-maintenance.ts` e `services/admin-integrations/server.cjs`; esses arquivos não foram alterados para mascarar o resultado.

## Acompanhamento externo

1. Search Console → Sitemaps: conferir a leitura de `https://comparacel.com.br/sitemap.xml` após a publicação.
2. Inspeção de URL → Testar URL publicada: testar `/celulares`, página 2, produto e comparação canônicos. Conferir conteúdo renderizado, indexabilidade e canonical escolhido pelo Google.
3. Desempenho: comparar períodos equivalentes, separar marca de consultas genéricas e filtrar por `/celulares`, `/produto/` e `/comparar/`. Observar impressões, cliques, CTR e consultas associadas, sem atribuir oscilações de amostras pequenas a uma causa única.
4. Indexação e Snippets do produto: acompanhar novos erros, exclusões esperadas por `noindex` e divergências de canonical. Validar alguns produtos exatos no Rich Results Test; famílias e fichas sem ofertas não devem receber ofertas/GTIN inventados para eliminar avisos.
5. Core Web Vitals: acompanhar dados reais do Search Console. A verificação local de rede e overflow não substitui métricas de campo.

Nenhuma posição, prazo de indexação ou exibição de resultado enriquecido é garantido. O sitemap e o código permitem a descoberta; a decisão de rastrear/indexar/canonizar continua sendo do Google.

Referências consultadas: documentação local do Next em `node_modules/next/dist/docs/`, [Product snippets](https://developers.google.com/search/docs/appearance/structured-data/product-snippet) e [canonicalização](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).

## Publicação e conferência pública

Publicado no frontend em `20261029-seo-catalog`; versão anterior `20261028-gigantec-logo` preservada. Worker privado e Laravel não foram trocados. Pacote SHA256 `0adb759b15e280005a9eb30b9ad120a855dcdb25d2295a2b5fe5a74e3e7d478c`, BUILD_ID `14wdKIfCjx1s-xcgprP53`, sem arquivos `.env*`, conferido antes da ativação. Prévia privada aprovou paginação, 404, redirecionamentos e identificação em revisão; ativação atômica e verificações de saúde concluídas. Serviços ativos, zero reinícios automáticos e limpeza de cache com resultado success.

No domínio `https://comparacel.com.br`, as mesmas **15 verificações HTTP/HTML** e os testes no Chrome passaram, incluindo categoria/produto/comparação visíveis sem JavaScript. Categoria: 24 cards no HTML, páginas com canonical próprio; paginação impossível e produtos/pares inexistentes: 404. Pares invertidos, alias de categoria e query de paginação: 308. Ficha com modelo divergente: aviso e noindex, sem Product JSON-LD. Valores contraditórios do Galaxy A37 omitidos e sinalizados. Navegação móvel sem overflow; zero downloads de `/api/catalog` antes da interação na ficha e um após selecionar para comparar. Resultados em `reports/seo-2026-10-29/public-rendering.json`, com capturas públicas no mesmo diretório.

O JSON-LD foi conferido no HTML e nos testes do projeto; o Rich Results Test hospedado pelo Google não foi executado. Não foram alteradas credenciais, DNS, configuração da propriedade do Search Console, dados brutos de produto ou histórico de preços. A revisão da identidade divergente e a confirmação de rastreamento/canonical no Google continuam pendentes externas.
