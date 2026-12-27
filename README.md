# ComparaCel

Astro SSR com interface React, Ant Design e fontes Manrope e Inter: catálogo, filtros,
comparação de fichas técnicas, blog e Web Stories.
As APIs executam em `server/api`, no próprio processo Astro, com backend Go.
A configuração de publicação está em [docs/astro-production.md](docs/astro-production.md).

## Desenvolvimento

```sh
npm install
npm install --prefix frontend-astro
cp frontend-astro/.env.example frontend-astro/.env
npm run dev
```

Os adaptadores de catálogo, imagens e dados acessam o backend Go. Configure
`LARAVEL_BACKEND_URL` e o token privado `LARAVEL_API_TOKEN` no ambiente do servidor.
Não há produtos fictícios quando o banco está vazio ou indisponível.

## Serviços atuais e compatibilidade

- Site público: Astro SSR com interface React + Ant Design; login Google e sessão pelo backend Go.
- Administração: painel servido pelo backend Go em `https://gerencia.comparacel.com.br/painel`.
- Persistência e arquivos: adaptadores `lib/laravel-database.ts` e `lib/laravel-storage.ts`.
- APIs do site: `server/api`, executando no próprio processo Astro.
- Hospedagem: servidor Hetzner, conforme [docs/hetzner-frontend.md](docs/hetzner-frontend.md)
  e [docs/astro-production.md](docs/astro-production.md). A Vercel não é mais usada;
  `vercel.json`, `next.config.ts` e `postcss.config.mjs` foram removidos na migração.
- Analytics do site: Google Tag Manager. A inicialização antiga do Firebase Analytics foi removida.
- Aplicativo móvel: descontinuado. O projeto Flutter, as rotas `server/api/mobile*`,
  `lib/mobile-sessions.ts`, a página `/entrar-app` e o SDK cliente `firebase` foram
  removidos. O pacote `firebase-admin` permanece porque `lib/firebase/admin.ts` ainda
  verifica tokens de sessão e porque `Timestamp`/`FieldPath` são usados na camada de
  dados; o armazenamento em si é o backend Go.

Os nomes `laravel-*` e as variáveis `LARAVEL_BACKEND_URL` e `LARAVEL_API_TOKEN` são
legado da migração e hoje endereçam o backend Go. Onde este documento menciona
Laravel, trata-se desse serviço, não de uma aplicação PHP. O Laravel foi retirado
da produção em 01/11/2026; o registro está em
`reports/migration/laravel-removal-20261101.json`. O overlay `deploy/laravel-admin`
e os testes diferenciais contra PHP também foram removidos; o Go passa a ser
verificado apenas pelos próprios testes. O histórico do Git preserva o overlay
caso alguma divergência precise ser investigada depois.

O módulo `lib/firebase/admin.ts` mantém os nomes usados pelos serviços existentes,
mas `getAdminDatabase()` e `getAdminBucket()` delegam ao backend Go. Tipos, timestamps,
IDs e URLs históricos ainda são reconhecidos para preservar os registros migrados.

As configurações de deploy de regras Firestore/Storage, emuladores e scripts de
escrita antigos foram removidos. Não execute deploy de regras por este repositório.
Exports históricos privados em `data/` e ferramentas de exportação para recuperação
foram preservados; eles não participam do build ou do atendimento do site.

## Validação

```sh
npm test
npm run lint
npm run typecheck
npm run build
```

## Imagens

As imagens cadastradas são servidas pela API Go ou pelas URLs HTTPS das lojas.
URLs antigas do Storage continuam reconhecidas pelos adaptadores que localizam as
cópias migradas. Não há upload do site para Firebase Storage.

## Navegação e comparações

- `/`: home com a identidade da logo, acesso às 11 categorias e destaques de produtos de categorias variadas.
- `/celulares`: catálogo filtrado para celulares.
- `/catalogo`: todas as categorias, com busca, filtros e ordenação.
- `/produto/[slug]`: imagens, ofertas, pontos positivos e ficha técnica completa.
- `/comparar`: seleção de dois produtos da mesma categoria.
- `/comparar/[produto-a]-vs-[produto-b]`: comparação compartilhável das fichas cadastradas.

A seleção é preservada em `sessionStorage` durante a navegação. O terceiro produto
não substitui os anteriores silenciosamente. As tabelas usam a união das especificações
dos dois produtos; informações ausentes aparecem como “—”. Destaques numéricos
só usam critérios `higherIsBetter` cadastrados e compatíveis nos dois produtos.
Não são inferidos vencedores a partir de campos sem critério ou dados ausentes.

A logo original é usada em `public/brand/comparacel.png`, sem alterar o arquivo.

```sh
npm test
# Com o servidor em 127.0.0.1:4321 e o backend Go configurado:
npm run test:e2e
```

Os testes de navegador consultam o catálogo pelo backend Go.
Verificam troca de seleção, comparação, navegação, persistência na sessão,
filtros por categoria e largura da página em uma tela de 390px.

## Comparador por seções

O comparador segue a estrutura da referência fornecida do Kimovil, usando a
identidade do ComparaCel: colunas alinhadas para as fotos, preços, notas, destaques
e especificações; menu de seções; identificação dos produtos fixa durante a
rolagem; filtro de diferenças; ofertas lado a lado e compartilhamento do link.

A troca de produto na página compartilhável atualiza a URL e salva a nova seleção.
Grupos explicitamente cadastrados são preservados. O grupo genérico de importação
“Especificações” é organizado na interface por características de tela, desempenho,
câmeras, conectividade, energia, software e demais campos, sem alterar os dados armazenados.
Seções aparecem conforme as características disponíveis na categoria comparada.
As notas e preços exibidos são os existentes no cadastro; não são importados da referência.

## Login, favoritos e comparações salvas

O login do site usa Google OAuth e sessão do backend Go. O cabeçalho
mostra “Entrar com Google” ou “Minha conta”. O login é solicitado também ao clicar
em um botão de gostar ou salvar sem sessão. Cancelamento, popup bloqueado e falhas
de rede são tratados com mensagens na interface.

- `/minha-conta`: comparações salvas, produtos favoritos, comparações favoritas e saída da conta.
- Produtos: botão de coração no card e botão de gostar na ficha.
- Comparações: gostar e salvar são independentes, com remoção pelo mesmo botão.

Os itens ficam em `users/{uid}/likedProducts`, `likedComparisons` e `savedComparisons`,
com atualização pela API Go. A interface não mostra o cache de outro UID ao
trocar de conta ou sair. As políticas da API restringem acesso ao dono da conta, validam
produtos ativos e exigem dois produtos diferentes da mesma categoria nas comparações.
Os documentos armazenam referências aos produtos e data de criação; não guardam
cópias de tokens, senhas ou dados do perfil Google.

Os domínios e retornos OAuth do site são configurados no backend Go e no projeto
Google OAuth.

### Comparações automáticas e conta privada

A página `/comunidade` mostra apenas os pares mais comparados, registrados automaticamente ao acessar uma ficha. Não há perfil público nem publicação manual no fluxo. Favoritos e comparações salvas permanecem privados em `/minha-conta`; o login com Google também permite reagir nas páginas de produto. Links antigos de perfis e publicações redirecionam para a lista. Os dados antigos não foram apagados.

### Visitas e termômetro de interesse

Páginas de produto e pares de comparação exibem visitas e o total agregado de favoritos. O termômetro no produto mede popularidade: visita = 1 ponto, favorito = 10; faixas em 0, 25, 100, 300 e 1.000 pontos. Ele não é uma avaliação de qualidade. Os totais de visitas começam com a implantação deste recurso, sem inventar histórico.

`POST /api/engagement` valida produtos ativos e compatibilidade do par, conta por transação e devolve apenas totais. Um cookie assinado, HttpOnly e SameSite=Lax identifica o navegador; a mesma página só registra outra visita após 30 minutos. Pares invertidos compartilham o contador. Sem cookie (ou após apagá-lo), o navegador será considerado novo; este contador não pretende identificar pessoas únicas nem bloquear automação sofisticada.

A API usa o token privado do backend Go e um `VIEWS_COOKIE_SECRET` aleatório
e estável. Os favoritos e recibos de deduplicação são persistidos no PostgreSQL do
backend Go (o MySQL permanece apenas nas ferramentas de restauração de snapshot), com
validação e contagem transacional no servidor. Os totais não expiram. Uma falha no
backend aparece como indisponibilidade, sem apresentar números inventados.

### Reações da comunidade e selos

Somente a página de produto oferece os botões de reação: triste (“Não gostei”), feliz (“Gostei”) e muito feliz (“Adorei”). Nos cards e na comparação, cada produto mostra apenas o grau agregado das reações, sua distribuição e o selo, sem permitir votar. A API aceita votos somente em produtos. O coração foi nomeado “Favoritar” para guardar itens sem confundir favorito com avaliação.

Os selos refletem a opinião da comunidade, separados do termômetro de interesse por visitas. Com menos de 10 votos por item, aparece “Aguardando opiniões”. A média suavizada é `(6 + feliz * 0.75 + muito_feliz) / (10 + total)`: ela adiciona 10 opiniões iniciais equivalentes a 60% para reduzir instabilidade em amostras pequenas. A partir de 65%, o selo “Em alta” é verde; até 40%, “Em baixa” é vermelho; entre essas faixas, “Opiniões variadas”. Essas escolhas são critérios do produto, ajustáveis; não uma estimativa de satisfação de todos os compradores.

`POST /api/reactions` verifica o token Google, email verificado e revogação da sessão. A transação mantém uma reação por UID/item, atualiza os totais ao trocar ou retirar e valida produtos ativos da mesma categoria. Os limites são aplicados no servidor: 20 votos/alterações numa janela de 24 horas a partir do primeiro voto, 10 segundos entre ações e 60 segundos para mudar a reação no mesmo item. Retirar é permitido mesmo após atingir a cota, mas deixa registro do horário para não burlar o intervalo retirando e recolocando. Repetir o mesmo pedido não soma outro voto nem consome a cota.

`reactionStats` é público e contém somente contagens. Os votos em `users/{uid}/reactions` só podem ser lidos pelo titular; contagens, votos e limites não aceitam escritas diretas do navegador. Os limites em `reactionBudgets` ficam privados. As regras precisam ser publicadas ao configurar outro ambiente. Os testes do emulador verificam concorrência, troca, retirada, limites, expiração da janela e isolamento. A proteção limita abuso por conta; múltiplas contas ainda exigiriam moderação e controles adicionais se houver ataques coordenados.

A interface usa `@remixicon/react` por meio de `ui/components/icons.tsx`. As reações usam os ícones de rosto triste, feliz e sorridente, com as mesmas formas no indicador e nos botões. Ícones decorativos ficam ocultos para leitores de tela; os botões têm rótulos e estado `aria-pressed`.

### Índice Comparacel (1 a 10)

Os cards compactos exibem contadores de reação junto ao coração e uma nota circular sobre a foto. A cor segue uma escala contínua de vermelho a verde. A página de produto oferece a explicação da nota.

O índice combina reações (50%), preço relativo à categoria (20%), favoritos (15%), pessoas que salvaram comparações contendo o produto (10%) e visitas (5%). Preço é `mediana da categoria / (mediana + preço)`; se faltar, seu peso é redistribuído. Favoritos e salvamentos usam crescimento logarítmico até 50, visitas até 1.000, começando no meio da escala sem atividade para não penalizar novos produtos. Reações usam a média suavizada existente. A soma ponderada é convertida para 1–10 e arredondada para uma casa decimal. Com menos de 10 opiniões, a nota é provisória e tem borda tracejada. É um índice de preço e interesse, não uma nota técnica ou garantia de qualidade.

`POST /api/product-metrics` recebe até 24 IDs ativos por consulta e retorna somente totais. Salvamentos contam UIDs distintos, para que vários pares salvos pela mesma conta não inflem um produto. O índice `savedComparisons.productIds` do tipo COLLECTION_GROUP/CONTAINS suporta essa leitura. A interface agrupa pedidos dos cards, reutiliza os resultados por 60 segundos e atualiza ao alterar favoritos/salvamentos; as reações vêm dos indicadores públicos em tempo real.

A barra fixa de comparação exibe miniaturas e nomes dos produtos selecionados, remoção individual, espaço para o segundo produto e ação para abrir o par. O layout branco e compacto mantém uma linha no desktop e duas linhas no celular, com a área de leitura reservada no fim da página.

### Mais comparados

`/comunidade` apresenta os pares mais acessados nos últimos sete dias (incluindo hoje), filtrados por categoria, com imagens e acesso à ficha. Usar o comparador registra o par automaticamente, sem exigir login ou publicar nome/opinião.

O registro ocorre junto à transação do contador de visitas. Cada navegador conta uma vez por par a cada 30 minutos; inverter os produtos mantém o mesmo registro. A coleção privada `comparisonActivity` mantém somente IDs de produtos, categoria, totais diários da última semana e atualização. `GET /api/popular-comparisons` devolve os 12 maiores totais por categoria, sem identidade de visitante, e lê as contagens atualizadas a cada consulta; a página atualiza a lista a cada minuto. Os dados anteriores à implantação do ranking não são inventados: a lista cresce com os acessos registrados a partir deste recurso. O título “Mais comparados” usa acessos como indicador de interesse, não pessoas únicas.

### SEO, sitemap e Google Tag Manager

O container do projeto Django (`GTM-PN53J4BW`) foi reaproveitado. `NEXT_PUBLIC_GTM_ID` permite trocá-lo e `NEXT_PUBLIC_SITE_URL` define o domínio canônico (padrão `https://comparacel.com.br`). O script e o fallback sem JavaScript estão no layout. A navegação interna envia `comparacel_page_view` ao `dataLayer`, com caminho, URL e título; configurar esse evento como gatilho no painel do GTM depende das tags do container. O Firebase Analytics foi removido do site.

No Astro, `SiteIntegrations.astro` atende os dois layouts e lê o GTM do ambiente
do servidor em runtime. Inclui também o AdSense `ca-pub-3752361675797235` e a
verificação HTML do Google quando `GOOGLE_SITE_VERIFICATION` estiver configurado.
Prévias não carregam scripts de marketing. O `ads.txt` mantém o mesmo publisher.
Validação e auditoria da migração em `docs/react-interface.md`.

### Cliques em ofertas e Meta Pixel

Todo botão "Ver oferta" aponta para `/api/oferta?p={produto}&o={oferta}&pos={posição}`.
O endpoint busca a URL da loja no catálogo (nunca aceita URL na query, então não é
um open redirect) e responde `302` imediatamente; o registro acontece depois.

Só um clique confirmado recebe a URL da loja: com `eid` (posto pelo navegador no clique)
ou `ir=1` (posto pela página de confirmação). Sem eles, robôs declarados voltam à página
do produto e os demais recebem uma página curta que o navegador atravessa sozinho. Isso
evita que rastreadores que seguem o `href` virem cliques de afiliado na Amazon.

1. **Navegador** (`lib/analytics.ts`): no clique, gera um `eventID` (UUID), envia
   `fbq('trackCustom', 'AffiliateClick', …, {eventID})` e o `affiliate_click` do
   `dataLayer`, e acrescenta `eid`, `pt` e as UTMs da sessão ao link antes da navegação.
   Os botões abrem em nova aba, então a página continua viva e o Pixel termina o envio
   — por isso não usamos `sendBeacon`. O segundo clique de um duplo clique reaproveita o id.
2. **Servidor** (`server/api/oferta/route.ts`): grava `affiliateClicks/{eid}` (produto,
   loja, oferta, posição, tipo de página, UTMs, se veio de anúncio Meta via `_fbc`) sem IP
   nem dados de contato. Com `META_CAPI_ACCESS_TOKEN`, envia o mesmo `AffiliateClick` à API
   de Conversões com o mesmo `event_id`; a Meta descarta a cópia duplicada e o servidor
   cobre quem bloqueia o Pixel. Robôs, pré-carregamentos e `HEAD` não são registrados.

O código base do Pixel (`init` + `PageView`) e o `ViewContent` ficam no GTM; o site
não carrega o Pixel. O `AffiliateClick` é disparado só pelo `lib/analytics.ts`
(`store`, `product_name`, `product_id`, `offer_id`… vindos dos `data-*` do botão), porque
precisa do `eventID` compartilhado com o servidor. **Não crie tag de `AffiliateClick` no
GTM**: cada clique iria duas vezes para a Meta. O `affiliate_click` do `dataLayer`
continua igual e ganhou `store` e `event_id`, para variáveis do GTM/GA4.

Não há evento `Purchase`: a compra acontece na loja.

Produtos, categorias e comparações recebem conteúdo inicial pelo servidor, além de título, descrição, canonical, Open Graph e Twitter. O catálogo público usa cache em memória de 60 segundos; somente campos públicos normalizados são enviados ao navegador. Produtos inativos e pares inválidos retornam 404. Pares invertidos redirecionam permanentemente para a ordem canônica. O servidor da hospedagem usa as credenciais privadas da API Go.

`/sitemap.xml` lista produtos ativos, categorias, marcas e até 5.000 pares válidos já importados/acessados, sem criar todas as combinações possíveis. `/robots.txt` informa o sitemap e bloqueia APIs, administração e conta privada. As fichas possuem JSON-LD de produto, ofertas cadastradas e breadcrumbs, sem apresentar o índice de popularidade como avaliação de compradores. O blog não foi migrado.

As URLs antigas `/compare/{par}`, `/compare`, `/comparacoes` e `/busca` redirecionam permanentemente para os destinos atuais. Categorias e marcas mantêm seus caminhos originais, sem a barra final. O host `www.comparacel.com.br` redireciona para o domínio canônico; DNS e certificado dos dois hosts devem apontar para a hospedagem ao colocar o novo site em produção.

Se a propriedade do Search Console usar verificação por HTML, configure `GOOGLE_SITE_VERIFICATION` com o código dessa propriedade; verificação via DNS permanece no domínio. Após publicar no domínio final, envie `https://comparacel.com.br/sitemap.xml` no Search Console. O código local não altera configurações do painel do Google nem garante indexação imediata.


### Painel administrativo

`/admin` oferece métricas agregadas, busca e filtros do catálogo, cadastro/edição de produtos, ativação/desativação, upload de imagens, ofertas por loja, ficha técnica por grupo, pontos positivos/de atenção, nota editorial e campos SEO. Marcas e lojas podem ser cadastradas para uso nas fichas. As categorias existentes são as 11 categorias do catálogo atual. Novos produtos começam como rascunhos e a URL de produtos existentes permanece fixa.

O acesso exige uma conta Google com e-mail verificado e autorização no servidor: configure `ADMIN_EMAILS` com os e-mails autorizados, separados por vírgula, ou use as permissões administrativas preservadas na base do backend Go. Sem uma dessas autorizações, o acesso é negado. `ADMIN_EMAILS` nunca deve receber o prefixo `NEXT_PUBLIC_`. O link para administração aparece na conta após a verificação do servidor. Na hospedagem, configure a mesma lista nos segredos do ambiente.

Todas as APIs `/api/admin/*` verificam token, revogação e permissão em cada pedido. Escritas também validam origem, campos, referências e limites. Não há caminho de escrita direta do navegador: o token privado do backend Go fica somente no servidor, e as regras Firestore/Storage que cumpriam esse papel foram removidas junto com a migração. Rascunhos, histórico do painel e auditoria não são disponibilizados nas APIs públicas nem no catálogo enviado ao navegador.

Cada alteração de produto tem uma versão: se outra edição salvou a ficha antes, o servidor responde 409 e pede para reabri-la. A gravação do produto e do registro privado `adminAudit` ocorre na mesma transação. O menor preço disponível é recalculado ao salvar; mudanças de preços conhecidos registram pontos reais em `priceHistory`. Não há exclusão definitiva de produtos no painel.

Imagens em JPG, PNG ou WebP são validadas pelo conteúdo, tamanho (até 5 MB), dimensões (até 5.000 px por lado e 16 milhões de pixels) e ausência de animação. O envio cria um arquivo novo em `products/admin/`; a imagem só entra na ficha ao salvar. Substituições não apagam arquivos antigos. O catálogo público tem cache em memória de até 60 segundos, invalidado pelo salvamento no processo que atende à alteração.

Os testes do emulador usam `demo-comparacel` para verificar criação, edição, rascunhos, referências, preços, histórico, auditoria, concorrência e bloqueio de escritas diretas. O teste de interface usa uma identidade simulada e intercepta todas as APIs administrativas, sem conceder privilégios nem alterar produtos reais.

### Cadastro e atualização pela extensão

Em `/admin`, abra **Extensão** para baixar o importador, gerar a chave de conexão ou revogar o acesso. Abra um produto da Amazon ou Mercado Livre no navegador e use a extensão para importar, atualizar apenas o preço, atualizar a ficha ou adicionar a oferta da outra loja. A extensão identifica anúncios vinculados e sugere fichas pelo nome/modelo. Produtos novos ficam como rascunhos para revisão no painel.

O painel mantém cadastro e edição manual, publicação, categorias, marcas e lojas. A interface de cadastro por links e a atualização de preços pelo servidor foram retiradas do painel. Consulte [as instruções da extensão](extensions/comparacel-collector/README.md) para instalação e uso.

### Autenticação da importação do Mercado Livre

Configure `ML_ACCESS_TOKEN` no ambiente do servidor. Para renovar automaticamente após HTTP 401, configure também `ML_CLIENT_ID`, `ML_CLIENT_SECRET` e `ML_REFRESH_TOKEN`. Também é possível iniciar apenas com estas três credenciais, sem access token. Reinicie o servidor após alterar o ambiente. Nunca use o prefixo `NEXT_PUBLIC_` nessas credenciais. Tokens renovados ficam em `adminImportCredentials/mercadolivre`, protegido pela regra padrão do Firestore que nega acesso ao cliente. Para substituir uma autorização existente, remova esse documento pelo Admin SDK/console e configure as novas credenciais. Não compartilhe refresh tokens com outro projeto ativo, pois são rotacionados.

A atualização de preços da Amazon usa primeiro a Creators API oficial, com `AMAZON_CREATORS_CLIENT_ID`, `AMAZON_CREATORS_CLIENT_SECRET` e `AMAZON_PARTNER_TAG`. Só aceita preço confirmado de produto novo, em estoque e disponível a qualquer comprador. Nos demais casos (sem estoque, exclusivo Prime, falha ou perda de acesso) a página do produto é consultada, como antes. A importação de produtos continua lendo a página. Fora do painel, `amazon-price-sync.cjs` roda no contêiner de integrações a cada seis horas (`comparacel-amazon-prices.timer`) e atualiza os preços confirmados pela API. Sem oferta em destaque, consulta as opções de compra da Amazon: salva o menor preço novo ou, se ninguém vende ou o anúncio foi removido, esconde a oferta até ela voltar, mantendo a página do produto no ar. O desconto exato de 5% ou 10% no Pix já cadastrado é mantido. Quando ninguém vende o anúncio, a rotina procura na API outro anúncio do mesmo produto (`lib/amazon-substitute.ts`): exige a mesma marca e o mesmo código de barras ou de modelo, e recusa qualquer diferença de cor, voltagem, medida, capacidade ou versão. Cada troca fica em `adminAudit` (`offer.amazon-substitute`) com o anúncio anterior; sem substituto, a oferta fica escondida até voltar a ter preço.

Informe uma URL de catálogo `/p/MLB…`, opcionalmente precedida pelo link de afiliado separado por espaço. O link de afiliado é preservado. Links `meli.la` sozinhos dependem do redirecionamento público e ainda podem receber HTTP 403; fornecer a URL de catálogo evita essa etapa. URLs `/up/MLBU…` são aceitas quando a URL completa contém `pdp_filters=item_id:MLB…` ou `wid=MLB…`. Nesse caso a importação consulta `/items/{id}`, preserva o afiliado e grava uma origem separada `item-MLB…`. Não substitua `/up/` por `/p/`. Se a API não retornar preço ou recusar a consulta de ofertas, a ficha é importada sem preço e o painel pede revisão; preços existentes são preservados.

### Categorias e home

Em **Admin → Categorias**, cadastre nome e URL da nova categoria. Ela fica disponível para edição e importação de produtos. Na mesma tela, escolha as categorias da seção **Comece pela categoria**, informe a ordem (menor primeiro) e a quantidade máxima, e salve. Somente categorias selecionadas com produtos ativos aparecem; 0 oculta todas. Ocultar da home preserva a página e os produtos no catálogo. Os quatro destaques ilustrativos do topo não são alterados por essa configuração.

### Usuários e acessos de funcionários

O painel mostra o total de contas cadastradas no backend Go (incluindo contas desativadas), e **Usuários e acessos** permite buscar por nome/e-mail e atribuir os perfis Usuário, Funcionário ou Administrador. O funcionário precisa entrar com uma conta Google verificada antes de ser listado. Administradores podem atribuir acessos; funcionários recebem somente as permissões selecionadas para visualizar/cadastrar/editar produtos, importar, gerenciar categorias, cadastrar marcas/lojas ou ver o histórico. Todos os funcionários autorizados podem consultar a visão geral e os dados de referência necessários ao painel. A contagem e a lista de usuários ficam restritas a administradores.

As permissões são armazenadas em `adminUserAccess/{uid}` e lidas no servidor em cada requisição. As políticas da API Go bloqueiam acesso direto sem autorização. Remover um acesso bloqueia as próximas requisições; atualizar o painel atualiza o menu. Cadastrar, editar ou importar produtos também concede visualização de produtos. Funcionários não podem atribuir roles ou permissões. Administradores definidos por `ADMIN_EMAILS` ou pela claim `admin` são preservados e não podem ser alterados pela interface; nenhum administrador pode alterar o próprio acesso. Alterações de acesso ficam registradas no histórico.

### Sugestões de comparação no sino

O avatar abre a conta; o sino sugere comparações para usuários logados com base no produto ou categoria visitados e nos favoritos. Cria somente uma sugestão por vez, com pelo menos dez minutos de intervalo e limite de seis por dia. Um único temporizador pendente é cancelado ao sair da página; não há polling, gravações no servidor ou envio em segundo plano. Abas ocultas não criam novas mensagens. Os candidatos pertencem à mesma categoria e são priorizados pela proximidade de preço e características.

Os avisos ficam no localStorage por usuário e navegador. Marcar como lido remove imediatamente o registro da mensagem, mantendo apenas o contador diário e os IDs necessários para não repetir a sugestão no dia. Avisos não lidos expiram em 48 horas, com limpeza no próximo acesso, retomada da aba ou vencimento do temporizador. O painel abre automaticamente no primeiro aviso do dia; os próximos incrementam o sino. Limpar os dados do navegador reinicia o histórico e o limite.

### Atualizar preços

Use **Atualizar apenas o preço** na extensão, com a página do produto aberta. O link de afiliado, a ficha e as outras ofertas são preservados. O preço coletado é salvo com histórico e auditoria.

### Compatibilidade de carregamento do Firebase Admin

O override `jwks-rsa > jose = 5.10.0` mantém o carregamento CommonJS usado pelo Firebase Admin compatível com runtimes sem `require(ESM)`. Sem esse ajuste, o carregamento de `firebase-admin/auth` pode falhar com `ERR_REQUIRE_ESM`, antes de atender páginas ou APIs. Referência: https://github.com/firebase/firebase-admin-node/issues/3181. O teste `tests/firebase-runtime.test.mjs` carrega Auth/App Check com `--no-experimental-require-module` e verifica a conversão de uma chave RSA de JWKS para PEM.

### Páginas institucionais

As rotas `/sobre`, `/contato`, `/politica-de-privacidade`, `/politica-de-cookies`, `/termos-de-uso` e `/transparencia` estão vinculadas no rodapé e no sitemap. O contato público padrão é `nevitonvelho01@gmail.com`. Para substituí-lo, configure `SITE_CONTACT_EMAIL` e gere um novo build para atualizar as páginas estáticas. Não há formulário ou envio de mensagens pelo servidor; o contato abre o cliente de e-mail do visitante.

Antes de solicitar a revisão do AdSense, confirme a identificação do responsável e as práticas reais descritas nas políticas, incluindo os fornecedores/etiquetas habilitados no Tag Manager e as configurações de anúncios. As páginas não implementam gestão de consentimento. Configure a solução apropriada no AdSense em **Privacidade e mensagens**, inclusive CMP certificada para os casos abrangidos pelos requisitos do Google, e valide o bloqueio/consentimento de etiquetas conforme necessário. A existência das páginas não garante aprovação.

Referências oficiais: [conteúdo obrigatório da política de privacidade](https://support.google.com/adsense/answer/1348695?hl=pt-BR), [preparação do site](https://support.google.com/adsense/answer/7299563?hl=pt-BR) e [requisitos de CMP](https://support.google.com/adsense/answer/13554116?hl=pt-BR).

### SEO e desempenho no admin

O módulo **SEO e desempenho** requer `seo.manage` (incluída para administradores). Permite diagnosticar produtos e comparações, sincronizar cliques, impressões, CTR e posição do Search Console e gerar sugestões factuais de título, metadescrição, descrição e temas pela OpenAI. A geração não salva conteúdo público: revise e edite os campos antes de clicar em **Aplicar conteúdo revisado**. O histórico permite carregar a versão anterior e reaplicá-la. Mudanças concorrentes são recusadas; preços, nomes, URLs e especificações não são alterados por esse módulo.

O checklist editorial (0–100) avalia campos próprios, descrição, imagem e especificações. As faixas de tamanho são referências internas, não limites de exibição nem notas do Google. O desempenho usa duas janelas consecutivas de 28 dias, com três dias de defasagem e datas do Pacífico. “Bom desempenho” exige 30 impressões, posição até 10 e CTR de 2%; “Oportunidade” usa posição até 20. São critérios de triagem. Ausência de linhas não comprova falta de indexação, e a API retorna principalmente as principais linhas, sem garantia de cobertura completa. Produtos desativados aparecem identificados. Comparações incluem pares conhecidos, personalizados ou encontrados no relatório; uma comparação válida também pode ser aberta pelo caminho canônico.

**Configuração local:** defina `OPENAI_API_KEY`, `OPENAI_MODEL`, `SEARCH_CONSOLE_PROPERTY` e `SEARCH_CONSOLE_CREDENTIALS_FILE` em `.env.local`. O arquivo de credenciais OAuth identifica o aplicativo, mas não substitui o consentimento da conta com acesso à propriedade. Para autorizar somente leitura:

```sh
node --env-file=.env.local scripts/connect-search-console.mjs
```

Abra o link exibido e autorize a conta com acesso ao site. O assistente usa callback local, `state` e PKCE, valida a propriedade e grava o refresh token e o JSON do cliente em `.env.local`, sem exibir segredos. Reinicie o servidor local. Para clientes OAuth do tipo web, é necessário cadastrar o URI de retorno permitido; prefira cliente desktop para esse assistente. Em produção, configure `SEARCH_CONSOLE_CREDENTIALS_JSON`, `SEARCH_CONSOLE_REFRESH_TOKEN`, `SEARCH_CONSOLE_PROPERTY`, `OPENAI_API_KEY` e `OPENAI_MODEL` como variáveis privadas da hospedagem. O caminho local de credenciais não existe no servidor de produção. Aplicativos OAuth em teste podem exigir que a conta conste como usuária de teste e seus tokens podem expirar; revise o status no Google Cloud. Uma conta de serviço também é aceita, desde que seu e-mail tenha acesso à propriedade, sem refresh token. Ative a Search Console API no projeto Google Cloud.

O modelo padrão é `gpt-5.4-mini`, configurável por `OPENAI_MODEL`. A OpenAI recebe somente dados de produtos e as principais buscas da página, quando disponíveis. Erros e cota são tratados sem aplicar conteúdo. Há intervalo de 30 segundos entre gerações e limite de 30 por conta/dia; sincronizações têm intervalo global de cinco minutos. `adminSeoLimits` guarda esses controles, `adminSeoReports/latest` o último relatório, `adminSeoHistory` as revisões e `seoPages` o conteúdo das comparações. O banco é o adaptador do backend Go, hoje em PostgreSQL. Conteúdo de produto usa os campos existentes e `seo_tags`; metadados sociais derivam dos mesmos títulos/descrições. Os temas são visíveis e não geram páginas de tags ou meta keywords. Publicação invalida os caches, mas a atualização no Google depende de novo rastreamento.

Referências: [Search Analytics API](https://developers.google.com/webmaster-tools/v1/searchanalytics/query), [OAuth para apps desktop](https://developers.google.com/identity/protocols/oauth2/native-app), [saídas estruturadas OpenAI](https://developers.openai.com/api/docs/guides/structured-outputs), [tags suportadas pelo Google](https://developers.google.com/search/docs/crawling-indexing/special-tags).

#### Autorizar Search Console por botão no admin

O botão **Autorizar Search Console**, disponível para administradores, inicia o OAuth no navegador e retorna a **SEO e desempenho**. Para produção é necessário cliente OAuth do tipo **Aplicativo da Web**, com retorno `https://comparacel.com.br/api/admin/seo/oauth/callback`. Configure seu JSON em `SEARCH_CONSOLE_CREDENTIALS_JSON` e um segredo aleatório estável de no mínimo 32 caracteres em `SEARCH_CONSOLE_TOKEN_SECRET`. O cliente Desktop do assistente local não aceita o retorno HTTPS de produção; esse assistente é apenas uma alternativa de desenvolvimento.

O fluxo usa `state` vinculado a cookie HttpOnly/SameSite, PKCE, validade de dez minutos, consumo único do estado e nova verificação de permissão administrativa no retorno. A propriedade é validada antes de salvar. Tokens renováveis são protegidos por AES-256-GCM em `adminSeoConnections/searchConsole`, nunca enviados ao navegador. `adminSeoOAuth` guarda os estados pendentes. Preserve a chave de proteção entre deploys; ao trocá-la será necessário autorizar novamente. **Desconectar** remove a conexão do site e impede novas consultas; a revogação global do consentimento pode ser feita nas configurações da conta Google. Funcionários com `seo.manage` podem usar a conexão, mas não conectar ou desconectar contas.

A geração de textos do sistema utiliza a OpenAI: Web Stories, SEO, revisão automática de SEO e sugestões de correspondência Awin. `OPENAI_MODEL` define o padrão (`gpt-5.4-mini`); `OPENAI_BLOG_MODEL`, `OPENAI_SEO_MODEL` e `OPENAI_AWIN_MODEL` permitem ajustes por módulo. Capas usam `OPENAI_BLOG_IMAGE_MODEL` (`gpt-image-2.5-flare`). A credencial `OPENAI_API_KEY` é privada e não vai para o navegador.
