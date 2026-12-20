# Blog do ComparaCel

O blog público vive em `app/blog` dentro da aplicação Next.js principal. Ele usa o mesmo cabeçalho, rodapé, sessão e build do comparador. O painel continua em `/admin?secao=blog`; as APIs e a persistência usam o servidor atual.

## Recursos

- Geração em uma etapa do artigo completo: título, descrição para busca, introdução, seções e imagem de capa.
- Escolha entre guia de compra de produto, artigo informativo e conteúdo para uma busca específica; neste último, pode informar a palavra-chave prioritária.
- Capas geradas pela OpenAI com base no assunto e na descrição visual do artigo, salvas no Storage do site; o editor mostra a prévia e permite gerar outra versão.
- Sugestões de pautas pela OpenAI para quem ainda não definiu o tema.
- Seleção de produtos com foto, categoria e menor preço disponível, pesquisável por nome, marca ou categoria.
- Editor de texto por seções, metadescrição, categoria, capa, autoria e fontes.
- Prévia do texto no painel; rascunho, publicação e agendamento com confirmação de revisão.
- Controle de revisão para evitar sobrescrever alterações feitas por outro editor.
- URLs fixas após o primeiro salvamento. Para retirar uma publicação, salve como rascunho.
- Permissão `blog.manage`, disponível aos administradores e atribuível a funcionários.
- Blog público com categorias, artigos relacionados, produtos vinculados, comparação direta de dois produtos da mesma categoria, compartilhamento, metadados e sitemap.

A interface editorial acompanha o layout atual do ComparaCel: tokens de cores compartilhados, destaques em violeta e lima, fundo suave, cards brancos e o mesmo contêiner responsivo do catálogo. Cabeçalho e rodapé são fornecidos pelo site; o CSS do blog cuida apenas do conteúdo editorial.

## Desenvolvimento

No servidor principal, configure as variáveis existentes de autenticação e Laravel e `OPENAI_API_KEY`. `OPENAI_BLOG_MODEL` usa `gpt-5.4-mini` por padrão. `OPENAI_BLOG_IMAGE_MODEL` usa `gpt-image-2.5-flare`. A credencial permanece apenas no ambiente protegido do servidor.

Na raiz, configure as variáveis existentes de autenticação e Laravel, `OPENAI_API_KEY` e, opcionalmente, `OPENAI_BLOG_MODEL` e `OPENAI_BLOG_IMAGE_MODEL`. Inicie a aplicação:

```bash
npm run dev
```
Acesse `http://localhost:3000/blog` e `http://localhost:3000/admin?secao=blog`.

## Publicação

1. Publique o projeto principal `comparacelnew`; páginas, API, administração e sitemap do blog são incluídos no mesmo deploy.
2. No painel, abra Blog, crie um artigo, escolha o tipo, descreva o assunto e, opcionalmente, selecione produtos ou uma palavra-chave. Clique em **Gerar artigo completo com IA**. O texto e a imagem de capa serão preparados como rascunho. Confira conteúdo e referências, complete a autoria, marque a revisão e publique ou agende.
3. Cadastre `https://comparacel.com.br/sitemap.xml` no Search Console. O sitemap principal inclui os guias e o sitemap dedicado fica em `/blog/sitemap.xml`.

O domínio público continua `comparacel.com.br/blog`. O domínio de hospedagem do segundo projeto é apenas a origem técnica; os canônicos apontam para o domínio público.

### Publicação realizada em 22/10/2026

- Blog público: `https://comparacel.com.br/blog`.
- Administração: `https://comparacel.com.br/admin?secao=blog`.
- Projeto principal: `comparacelnew`; o blog é servido diretamente pela rota `/blog`.

Os deploys foram feitos pela CLI. A versão principal preservou os arquivos da produção anterior e acrescentou a integração do blog. Artigos publicados no painel não exigem novo deploy. As alterações de código continuam na árvore local e devem ser versionadas antes de futuros deploys pelo GitHub.

As páginas `/blog`, `/blog/sobre`, `/blog/[slug]` e `/blog/sitemap.xml` pertencem ao App Router principal. O cabeçalho e o rodapé são exatamente os componentes compartilhados com o restante do site.

Verificação pública, com navegador e sem credenciais administrativas:

```bash
node scripts/check-blog-production.mjs
```

Foram conferidos o catálogo existente, a API pública do blog, a exigência de autenticação no admin, o sitemap, páginas inexistentes, os assets pelo domínio principal e o layout em desktop e celular. As capturas ficam em `test-results/blog-production`. Nenhum artigo foi publicado automaticamente; o primeiro conteúdo deve ser criado e revisado pelo painel.

## Persistência, agendamento e limites

Usa as coleções `blogPosts` e `adminBlogLimits` pelo adaptador Laravel já existente e registra alterações em `adminAudit`. Não depende de acesso direto do navegador ao banco. O backend genérico deve aceitar essas coleções no ambiente de destino.

As datas são salvas em UTC. O painel converte a data e hora locais para UTC; a leitura pública exibe datas de São Paulo. O agendamento não exige cron: em cada acesso, a API pública confere status, revisão e data. Conteúdo em rascunho ou futuro não é retornado publicamente. As páginas do blog e a API usam dados sem cache; isso permite retirar um artigo ou iniciar um agendamento sem aguardar revalidação. O sitemap principal mantém sua política de cache existente; o sitemap do blog consulta o estado atual.

A geração de texto limita cada conta a uma solicitação a cada 30 segundos e a 100 solicitações por dia UTC. As capas têm limite independente de 15 segundos entre gerações e 30 por dia. Os limites são aplicados no servidor; tentativas iniciadas consomem o limite mesmo se o provedor falhar. A chave fica somente no servidor. Capas geradas são otimizadas em WebP e enviadas ao Storage, e o editor pede texto alternativo antes da publicação.

Os textos da IA são sempre rascunhos sem autoria inventada, sem fontes inventadas e sem publicação automática. O responsável deve confirmar os fatos e acrescentar referências quando necessário. Conteúdo é renderizado como texto, sem executar HTML enviado pelo editor ou pelo modelo.

## Verificação

```bash
node tests/blog.test.mjs
npx playwright test tests/blog-admin.spec.ts
node tests/blog-ui-smoke.mjs
npx tsc --noEmit
npm run build
```

Quando o ambiente restringe processos internos do Turbopack, o mesmo build pode ser verificado com `npm run build -- --webpack`.

O teste de navegação pública requer o build do blog pronto e usa as portas locais 3101 e 3102 com dados de demonstração. Gera capturas desktop e mobile em `test-results/blog`. Os testes do editor simulam autenticação e respostas da OpenAI; não consomem a API real nem escrevem conteúdo em produção.

## Artigos com produtos e ofertas

O editor permite buscar produtos pela pauta e palavra-chave, ver foto/preço/especificações e adicionar ou remover até oito modelos sem digitar identificadores. Ao gerar um guia de compra ou conteúdo SEO sem seleção, a busca usa o OpenSearch e confere as fichas e ofertas ativas na base principal. A seleção respeita dimensões explícitas, como TV de 32 polegadas, e não completa listas com modelos inexistentes. Se não houver correspondência, é preciso ajustar a busca ou escolher conteúdo informativo.

A geração recebe apenas nomes, IDs e especificações do catálogo. Cada modelo recebe uma seção vinculada; o editor mantém esse vínculo ao salvar. O blog mostra uma tabela de produtos no início e botões de afiliado nos blocos individuais, usando os links, lojas, preços e condições das ofertas cadastradas. Preços não são inventados nem fixados pela IA no texto. Os links externos mantêm `rel=sponsored`; o acesso à ficha e ao comparador continua disponível. Geração cria rascunho sem revisão e nunca publica automaticamente.

As capas ilustrativas são gravadas em `products/admin/blog-cover-<uuid>.webp`, caminho aceito pela API Laravel de mídia. O caminho antigo `blog/covers/...` era rejeitado com HTTP 422. A correção mantém a validação de tipo/tamanho e a API de download existente.

Validações específicas: `node tests/blog-editor-smoke.mjs` (busca, seleção, geração simulada e salvamento), `node tests/blog-offers-smoke.mjs` (artigo com backend isolado e destinos de afiliado), `node --test tests/blog.test.mjs tests/blog-image.test.mjs`. Esses testes não geram conteúdo pago nem publicam artigos no catálogo real.

## Listagem, capas e autoria

A página `/blog` destaca o último post e lista os artigos anteriores logo abaixo, com seis por página. `pagina` controla a navegação e `categoria` preserva o filtro; nenhum artigo é consumido apenas pela antiga coluna lateral. O destaque aparece somente na primeira página sem filtro. A paginação é testada também com dois artigos, múltiplas páginas e mudança de categoria.

Capas horizontais preenchem o quadro sem margens internas; fotos verticais/quadradas de produtos usam uma composição editorial em violeta com título e imagem preservada. Capas ausentes ou com erro têm fallback editorial. As fotos do catálogo aparecem na tabela comparativa, nos blocos de oferta e na coluna de produtos relacionados.

A biografia do autor é opcional, inclusive ao publicar e agendar. O campo mantém o limite de 800 caracteres; quando vazio, não gera parágrafo nem descrição de autoria vazios no JSON-LD. O nome do autor e a revisão editorial seguem as validações existentes.

## Edição visual e navegação do painel

A lista em `/painel/blog` abre a criação em `/painel/blog/novo` e a edição em `/painel/blog/{slug}/editar`. O salvamento de um artigo novo atualiza a URL para a edição. Cada página mantém as permissões de `blog.manage`.

Introdução e conteúdo das seções usam Editor.js 2.31.7, com títulos, listas, citações, negrito, itálico e links. Os arquivos oficiais ficam hospedados no próprio painel; nenhuma CDN adicional é necessária. Artigos antigos são carregados a partir do texto existente. O salvamento mantém texto simples para compatibilidade e blocos opcionais para preservar a formatação; o frontend renderiza apenas elementos e links permitidos. Produtos continuam vinculados às seções.

Cada bloco individual de produto mostra somente o link de afiliado da oferta ativa de menor preço cadastrada e o botão “Ver produto e mais ofertas” para a ficha no ComparaCel. Ofertas indisponíveis não participam da escolha.

Publicado em 25/10/2026: release `20261025-blog-editor` no frontend, serviço de integrações e painel Laravel. Build de produção, testes do editor e do artigo em navegador, 17 testes do modelo editorial e 14 testes Laravel (153 assertions) aprovados. O artigo público de cafeteiras foi conferido após o deploy: cinco blocos, cada um com um único link de afiliado e um acesso à ficha do produto.

## Diagnóstico de falhas da geração

A geração distingue resposta interrompida (incluindo `MAX_TOKENS`), JSON inválido, campos inválidos, produto sem seção e descrição de capa ausente. Os registros incluem somente modelo, etapa, motivo de término, contagem de tokens e quantidade de produtos; não guardam chave nem texto do artigo. Falhas antigas não possuem diagnóstico retroativo.

A resposta de artigos permite até 16384 tokens; pautas usam 2048. O esquema exige uma análise por chave curta (`p1` a `p8`), e o servidor associa cada análise ao ID real do catálogo. IDs longos não fazem parte do esquema do provedor. Metadados longos são encurtados nos limites editoriais, mantendo o corpo do artigo e as verificações de integridade. Não há repetição automática de chamadas pagas. Testes com respostas simuladas cobrem metadados longos, resposta interrompida, produto ausente, campos inválidos e JSON incompleto.


## Integração OpenAI

A geração de artigos e pautas usa a Responses API (`/v1/responses`) com saída JSON estruturada estrita e `store: false`. As análises de produtos são campos obrigatórios separados; o servidor preserva os IDs e nomes reais ao montar as seções. A geração de capas usa `/v1/images/generations`, qualidade média, tamanho 1536×1024 e WebP, com o mesmo tratamento e armazenamento já usados pelo blog. Não há fallback automático para o Gemini nem chamadas pagas repetidas automaticamente.

Referências oficiais: [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [geração de imagens](https://developers.openai.com/api/docs/guides/image-generation).

Publicação OpenAI em 25/10/2026: release `20261025-blog-openai` para frontend e integrações. Testes: 20 verificações automatizadas aprovadas, build de produção concluído, geração real de artigo com oito produtos e geração real de capa WebP validadas. Os resultados de diagnóstico não foram salvos como artigos nem publicados.

Capas sem tipografia: o pedido de imagem descreve uma fotografia de objetos e ambiente, não uma peça gráfica. A pauta serve somente como referência de assunto; suas palavras e números não devem aparecer na imagem. Títulos, legendas, letras, números, logos, ícones e elementos gráficos sobrepostos são explicitamente vedados no pedido. Capas já salvas continuam iguais até gerar e salvar uma nova versão no editor.

## Produto de referência nas capas

Ao gerar uma capa, o editor envia somente os IDs dos produtos vinculados ao artigo. O servidor compara os preços das ofertas ativas desses produtos, escolhe a maior oferta e usa a foto cadastrada daquele produto como referência visual na API de edição de imagens da OpenAI. Preços e URLs enviados pelo cliente não participam da escolha. Ofertas indisponíveis, sem link ou sem preço positivo são ignoradas. A composição mantém a orientação de fotografia sem texto, ícones ou legendas sobrepostos.

Se o produto escolhido não tiver foto ou a imagem estiver inacessível, a geração é interrompida antes da chamada paga; o sistema não substitui o modelo por outro genérico. Artigos sem produtos vinculados continuam usando uma fotografia genérica relacionada à pauta. O painel informa o nome e o preço da oferta que definiu a referência; só salvar o artigo aplica a capa.

Validação da capa por produto: 22 testes de blog/imagens aprovados, fluxo do editor validado em navegador, build de produção aprovado e geração real com foto de referência validada entre oito produtos. A imagem de teste foi inspecionada com a foto original e não foi aplicada a nenhum artigo.

## Composição física das capas por categoria

`lib/blog-cover-composition.ts` aplica regras por nome do produto, depois categoria e por último pauta. A composição usa uma única unidade principal, preserva a foto de referência e evita colagens, acessórios extras, peças flutuantes, reflexos duplicados e recursos inventados. Pares inerentes, como fones esquerdo/direito, contam como um produto. Categoria desconhecida usa cenário neutro quando não é possível determinar a instalação.

Há orientações específicas para climatização, geladeiras/freezers, lavadoras, lava-louças, fogões/cooktops/fornos, pequenos eletrodomésticos, TVs/monitores, computadores/celulares, áudio, relógios, aspiradores, ventiladores, impressoras, câmeras, cuidados pessoais e ferramentas. Ar-condicionado split mostra só uma evaporadora interna, sem condensadora, motor externo ou segunda unidade. Portáteis, modelos de janela e de teto preservam sua instalação. A imagem de teste real com quatro produtos foi conferida: uma unidade interna, sem condensadora; nenhum artigo foi alterado.

## Pesquisa externa para os artigos

Artigos usam a ferramenta `web_search` da Responses API antes da redação, com pesquisa obrigatória e retorno do registro de fontes. Pautas sugeridas não fazem pesquisa. O pedido prioriza fabricante, manual e órgãos técnicos, exige correspondência do modelo e variante e proíbe importar características de versões semelhantes. Lacunas não confirmadas permanecem explícitas; conflitos com o catálogo devem ser indicados. Preços e destinos de afiliados continuam sendo do catálogo.

As fontes usadas entram no campo editorial `sources`, já editável no painel e exibido em “Fontes consultadas” no artigo. O servidor aceita somente URLs HTTPS presentes nos resultados/citações devolvidos pela ferramenta; URLs inventadas, pesquisa ausente e lista vazia impedem aceitar o rascunho. Essa validação comprova a procedência do link, não substitui a revisão da correspondência entre cada afirmação e sua fonte. As instruções pedem atribuição pelo nome da fonte nos parágrafos com informações externas. Dados pesquisados não alteram fichas técnicas e a geração não salva nem publica automaticamente. A pesquisa acrescenta o custo da ferramenta à chamada de geração; não há repetição paga automática.

Publicado em 25/10/2026: release `20261025-cover-research` no frontend e serviço de integrações. Validação: 27 testes automatizados aprovados, lint e TypeScript aprovados, build de produção concluído, geração real de capa inspecionada e geração real com ficha vazia complementada por fontes oficiais e manual. Nenhum artigo de teste foi salvo ou publicado; serviços ativos e autenticação dos endpoints conferidos após o deploy.

## Escolha do produto para a capa

O editor oferece “Produto de referência da capa” com os produtos vinculados ao artigo e a opção “Automático: produto com a maior oferta ativa”. A escolha manual tem prioridade sobre a comparação de preços e fica salva em `coverProductId`, campo opcional compatível com artigos antigos. Ao remover o produto escolhido, o editor volta para automático. O servidor confirma que o ID pertence ao artigo e ainda tem oferta ativa e foto válida antes da geração; uma seleção inválida não é substituída silenciosamente por outro produto. Salvar o artigo persiste a preferência e a capa gerada.

Publicado em 25/10/2026: release `20261025-cover-choice` no frontend, integrações e painel Laravel. 29 testes automatizados aprovados e fluxo do editor validado em navegador: automático/manual, preferência salva após reabrir, remoção do produto e visualização móvel. Build e cache dos templates aprovados; serviços ativos e proteção dos endpoints conferidos após o deploy.

## Abas do editor e prévia da capa

O painel divide a edição em Pauta e IA, Produtos, Conteúdo, Capa e Publicação. Alternar abas preserva os campos e os blocos Editor.js; a navegação usa roles ARIA, foco e setas/Home/End. A busca abre Produtos e a geração do artigo abre Conteúdo. O salvamento direciona para o primeiro campo obrigatório inválido, inclusive em uma aba oculta.

Produtos selecionados e resultados usam grades responsivas com fotos de altura consistente e ações alinhadas na base dos cards. A aba Capa mantém a seleção de referência e mostra a imagem gerada imediatamente, antes de salvar, além de capas existentes e URLs editadas manualmente. Há mensagens para imagem ausente, carregamento, falha e URL inválida. A prévia não publica nem salva o artigo.

Validação em navegador: abas, navegação pelo teclado, campos obrigatórios, geração automática/manual, imagem visível antes do primeiro salvamento, preferência persistida ao reabrir, remoção do produto e layout móvel aprovados.

## Biblioteca de artigos no painel

A listagem mostra miniatura de capa com fallback, título vinculado à edição, resumo, categoria, situação, data e quantidade de produtos. O topo resume artigos, publicados, rascunhos e agendados. A busca ignora acentos e inclui título, URL e categoria; filtros por situação e ordenação reiniciam a paginação de seis artigos. Estados vazios distinguem biblioteca sem artigos e busca sem resultados. O link público aparece somente para artigos revisados cuja data de publicação já chegou. Testes em navegador cobrem filtros, ordenação, paginação, capas, estados vazios, layout móvel e abertura do editor.

## Importar artigo pronto

Os textos são escritos fora do painel. Em **Novo artigo > Pauta e importação**, cole o JSON em “Importar artigo” e clique em “Preencher editor”. Exemplo válido: [`blog-importacao-exemplo.json`](blog-importacao-exemplo.json).

- A conversão e a validação rodam no navegador (`admin-react/src/blog-import.ts`), com a sessão do painel. Não há endpoint, token ou chave próprios. Nada é salvo até clicar em “Salvar artigo”.
- A importação nunca marca “Revisei as informações…” e recusa `"situacao": "publicado"`. Só preenche artigos novos: um artigo já salvo não pode ser sobrescrito.
- Erros impedem o preenchimento e citam o campo; avisos não impedem. `data_publicacao` sem fuso é horário de Brasília. `produto_slug` aceita o slug ou o endereço da página do produto.
- `assunto`, `tipo` e `palavra_chave` ajudam a buscar produtos e não são gravados no artigo.
- Markdown aceito: parágrafos, listas, negrito, itálico, H3/H4, links, citações e tabelas (até 60 linhas e 12 colunas). HTML, imagens no texto e links sem HTTPS são retirados. O site limpa o conteúdo de novo ao exibir (`lib/blog-render.ts`).
- Links do próprio site saem relativos e sem `rel`; externos com `rel="noopener"`; links da Amazon, do Mercado Livre e da Shopee mantêm `nofollow`, porque podem ser de afiliado.
- Sem capa, o site usa a imagem da categoria (`lib/blog-covers.ts`, desenhadas por `frontend-astro/scripts/blog-covers.mjs`). O artigo gravado não muda.

O editor não gera mais texto por IA. `lib/openai-blog.ts` e as ações de geração de `blog/generate` continuam no servidor, sem uso pelo painel; a rota ainda lê o CSV de palavras-chave.
