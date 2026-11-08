# Interface pública em Svelte

A interface usa Astro SSR para rotas, respostas HTTP, metadados e acesso ao
backend. Todos os componentes visuais ativos de `frontend-astro/src/components`
são Svelte, em `components/svelte`. Não há integração React na configuração nem
nas dependências do frontend. O empacotador rejeita React e Next na árvore de
runtime rastreada.

`Header.svelte` e `Footer.svelte` são usados na home e em todas as outras rotas.
`PageRouter.svelte` seleciona catálogo, conta, marcas, rankings, produto,
comparação, blog, stories, páginas institucionais, login mobile e erros.
`Home.svelte` e `HomeCard.svelte` também substituem os componentes Astro e os
listeners imperativos anteriores. Astro continua responsável pelos documentos
HTML e pelas rotas; Web Stories mantêm o documento AMP gerado no servidor.

Os componentes usam daisyUI 5, com tema roxo e verde e estilos compartilhados.
A fonte Manrope variável, pesos 400 a 800, é servida em `/brand/`; a licença
oficial acompanha o arquivo. Ela substitui a Poppins, após revisão visual solicitada. Os imports CSS do layout React anterior foram
retirados, eliminando os dois cabeçalhos e as regras que encobriam os títulos.

As regras de domínio continuam nos módulos TypeScript: preços, disponibilidade,
identidade, especificações, comparações, cache, histórico e autorização. O wrapper
`cache` não depende de um dispatcher React; os caches explícitos continuam
limitados por TTL e tamanho e preservam a invalidação existente.

O conteúdo editorial usa `lib/blog-render.ts` no servidor para produzir HTML
seguro. Somente tags inline permitidas e links validados são renderizados; texto,
URLs e citações são escapados. A suíte de citações e conteúdo passou usando esse
renderizador, sem React.

## Validação local

- `npm run build`: aprovado, sem advertências de módulos Node no navegador.
- `npm run check --prefix frontend-astro`: zero erros e zero avisos.
- `npm run typecheck`: aprovado.
- `npm test`: 362 aprovados e um ignorado, sem falhas.
- `npm test --prefix frontend-astro`: três testes aprovados, cobrindo SSR,
  metadados, redirects, APIs, hidratação, sessão, favoritos, comparação salva e logout.
- `npx playwright test tests/price-history-ui.spec.ts`: aprovado; gráfico Svelte
  em 1440, 390 e 320 pixels, teclado, capturas reais, filtros e médias diárias.
- `node frontend-astro/tests/svelte.browser.mjs`: 24 famílias de páginas em
  três larguras (72 verificações), com fonte Poppins, cabeçalho único de mesma
  altura, títulos sem sobreposição, ausência de React e de overflow.

Capturas e evidências locais: `reports/svelte-migration/validation.json`.
O backend de testes é simulado. Esses testes não fazem login em conta Google real
nem geram conteúdo pago. A operação da produção está em `astro-production.md`.

## Ajuste de tipografia

Manrope substitui Poppins na interface inteira, com títulos menos comprimidos e
pesos mais equilibrados. Preços usam algarismos tabulares. A fonte variável é
hospedada localmente em `manrope-variable.ttf`, com licença OFL oficial.
O logo também se adapta ao espaço ao lado do login no cabeçalho de 320 pixels.
Build aprovado e 12 combinações de quatro rotas/três larguras verificadas;
a revisão específica do cabeçalho passou em mais seis combinações. Evidências
em `reports/manrope/validation.json` e `reports/manrope/header/validation.json`.

## Página de produto — continuação em 01/11/2026

A página inclui galeria com ampliação, resumo do menor preço e outras lojas,
filtro de ofertas por versão e histórico com gráfico e resumo lateral. No
celular, as três colunas do topo ficam empilhadas. As ofertas mantêm os links
afiliados e as condições de pagamento cadastradas. O histórico permanece no
escopo da ficha, inclusive ao filtrar ofertas de uma família de versões.

Validação retomada: build, checagem TypeScript e Svelte aprovados; três testes
de integração passaram. O teste `product-reference.browser.mjs` passou em
1440, 390 e 320 pixels com catálogo e histórico simulados, incluindo ampliação
da imagem, preços, disposição dos blocos, hidratação e ausência de overflow.
Capturas e resultado atual em `reports/product-reference/`. A simulação não
valida disponibilidade ou preços das lojas reais.

Publicação autorizada e concluída na release `20261101T124901Z-production`.
A aceitação no domínio público passou em dez rotas e três larguras (30
combinações), incluindo a ficha real do iPhone 16, sem erros de hidratação ou
overflow. Sessão anônima e redirecionamento Google conferidos; login Google
interativo não executado. Evidências em `reports/product-production/validation.json`.

## Carregamento com skeleton do daisyUI

`LoadingSkeleton.svelte` usa a classe nativa `skeleton` para representar conta,
itens salvos, consultas de comparações e estatísticas enquanto suas requisições
estão pendentes. O cabeçalho reserva o espaço da conta. A galeria usa o mesmo
efeito até a imagem carregar, incluindo recuperação de imagens em cache e
alternativa de imagem indisponível em caso de erro. Não há espera artificial.

Os placeholders anunciam seu estado com `role="status"` e `aria-busy`; as formas
decorativas ficam ocultas dos leitores de tela. A animação respeita
`prefers-reduced-motion`. Resultados existentes são preservados ao carregar mais
comparações; falhas encerram o skeleton e mantêm o botão de tentar novamente.

Build, TypeScript, Svelte e os três testes de integração aprovados.
`node frontend-astro/tests/skeleton.browser.mjs` valida requisições controladas,
respostas, falhas, imagens em cache e movimento reduzido em 1440, 390 e 320
pixels. Capturas e resultados em `reports/skeleton/validation.json`.

Publicado na release `20261101T130605Z-production`. A aceitação pública passou
em quatro rotas e três larguras (12 combinações), sem erros de hidratação ou
overflow, com sessão anônima e redirecionamento Google conferidos. Evidências
em `reports/skeleton-production/validation.json`.

## Restauração das integrações Google

A auditoria comparou o layout versionado, os 204 arquivos JavaScript do servidor
Next preservado em `20261030-awin-identity`, a configuração pública do ambiente
e o Nginx. GTM `GTM-PN53J4BW` e AdSense `ca-pub-3752361675797235` estavam no
Next e ausentes dos dois layouts Astro. Não foram encontrados outros domínios de
rastreamento diretamente embutidos nessa release entre os provedores auditados.
Tags publicadas dentro do GTM continuam sob controle do container existente.
O Firebase Analytics estava explicitamente desligado no ambiente de produção.
O download público dos scripts GTM e AdSense retornou 200. O recurso publicado
do container contém a Google tag `G-L77LG1KMS4` (`__googtag`) e nenhuma tag de
HTML personalizado. Auditoria em `reports/integrations/providers.json`; não
foi alterada a configuração do container nem verificada a recepção no painel GA4.

`SiteIntegrations.astro` restaura o bootstrap GTM, o fallback `noscript`, o
AdSense assíncrono no head e o suporte a `GOOGLE_SITE_VERIFICATION` quando
configurado. Não havia token dessa verificação no ambiente auditado. O GTM é
lido do ambiente do servidor durante a requisição, evitando que a substituição
de `NEXT_PUBLIC_*` no build congele um valor vazio. Prévias não carregam os
scripts externos. `ads.txt` já estava preservado.

`Analytics.svelte` volta a emitir `comparacel_page_view` com caminho, URL e
título. Cards da home e catálogo voltam a marcar ofertas e cliques; listas de
ofertas usam os atributos esperados de loja e posição. Links afiliados não são
reescritos. Não foi adicionada uma segunda Google tag ou configuração GA4.

Build, TypeScript, Svelte, lint do helper e cinco testes de integração/configuração
aprovados. `node frontend-astro/tests/integrations.browser.mjs` passou em home,
catálogo com busca, produto, comparação e artigo. Cobertura: um carregamento
de cada script, um page view, impressões deduplicadas, cliques com loja/posição,
fallback sem JavaScript e `ads.txt`. Provedores são interceptados no navegador
para não enviar conversões de teste. Resultados em `reports/integrations/validation.json`.

Publicado na release `20261101T131919Z-production`, com aceitação pública
aprovada em home, catálogo, produto real e blog. Resultados em
`reports/integrations-production/validation.json`. A versão anterior foi
preservada para reversão.

## Skeleton durante o recebimento da página

Os placeholders anteriores cobriam requisições no navegador, mas não o intervalo
entre a chegada do cabeçalho e a renderização do conteúdo principal. O Astro
serializa as props da ilha antes do HTML do componente; no catálogo, esse
intervalo podia mostrar apenas o cabeçalho e uma área branca.

`PageLoadingShell.astro` envia um skeleton estático antes das props da página,
na home e nos layouts das demais rotas. O CSS o oculta assim que o `main`
servido aparece, inclusive sem JavaScript. `page-loading.ts` também o exibe
durante navegação interna e envio da busca; preserva links da mesma página,
downloads, abas novas e a restauração do histórico. Não altera o conteúdo SSR,
os metadados nem os scripts Google restaurados.

`node frontend-astro/tests/page-loading.browser.mjs` pausa de fato a resposta
HTTP antes das props e antes dos cabeçalhos da navegação seguinte. Aprovado em
1440, 390 e 320 pixels, com capturas, busca, links hash, restauração de histórico
e teste sem JavaScript. Resultados em `reports/page-loading/validation.json`.
Build, TypeScript, lint do controlador e os cinco testes de integração passaram.

As imagens da interface continuam usando `<img>` em Svelte. A otimização por
`astro:assets`, incluindo `getImage()` no servidor, ainda não foi implementada.
`Image` e `Picture` não podem ser importados diretamente em componentes Svelte;
ver a [documentação de imagens do Astro](https://docs.astro.build/en/guides/images/#images-in-ui-framework-components).
