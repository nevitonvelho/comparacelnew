# Operação do frontend Astro

O frontend de produção usa `frontend-astro`, SSR com Astro e componentes Svelte, com daisyUI e fonte Manrope.
O backend Go, a base de dados e as sessões existentes são preservados.
O código atual executa as APIs de `server/api` diretamente no Astro, por meio de
`frontend-astro/src/lib/api-router.ts`, sem proxy para Next ou `API_SERVICE_URL`.
Os adaptadores compartilhados usam `LARAVEL_BACKEND_URL` e `LARAVEL_API_TOKEN`
para acessar o backend Go; os nomes foram preservados por compatibilidade.
A release atual já executa essas APIs diretamente no Astro.
O serviço Next foi parado e desabilitado após autorização de publicação.

## Publicação e limpeza (desde 11/11/2026)

Publique com `deploy/hetzner/publish-astro.sh`. O script compila, empacota,
envia, ativa com `activate-astro.py` e apaga o pacote local ao terminar.

`activate-astro.py` agora:

- recusa o deploy se houver menos de 1,5 GB livres em `/`, sem alterar nada;
- depois de uma troca aprovada, apaga o pacote enviado a `/tmp` e mantém só as
  3 releases `*-production` mais recentes, nunca removendo uma release usada por
  um serviço `comparacel-astro*` ou apontada por `current`;
- se a ativação falhar, apaga a release que não entrou no ar e mantém o pacote.

Motivo: em 11/11/2026 o disco (38 GB) chegou a 100% depois de vários deploys
seguidos. O Postgres do backend Go parou de gravar, as imagens responderam 500 e
as páginas de produto 503 até o espaço ser liberado. O ext4 reserva cerca de 5%
do disco para o root, que o Postgres não pode usar.

Publicado em 01/11/2026 em `https://comparacel.com.br`, para todos os visitantes.
Release atual: `/var/www/comparacel-astro/releases/20261101T142939Z-production`.
Serviço ativo: `comparacel-astro-4432.service`, em `127.0.0.1:4432`.
Reversão para o Astro anterior:
`/var/www/comparacel-astro/before-production-20261101T142939Z`.
O Astro anterior e a prévia estão parados e desabilitados, com arquivos
preservados. O mapa atende com Astro tanto sem cookie quanto com o cookie antigo.

Validação da restauração Google: cinco testes locais de integração/configuração
e teste Chromium em home, catálogo, produto e blog públicos, sem erros de
JavaScript, com carregamento único dos scripts e eventos deduplicados. Relatório
em `reports/integrations-production/validation.json`. A rodada visual anterior
em 1440, 390 e 320 pixels está em `reports/skeleton-production/validation.json`.
O login interativo com uma conta Google real não foi executado.

## Skeleton do carregamento inicial — 01/11/2026

Release `20261101T133608Z-production`, serviço `comparacel-astro-4433`.
Pacote `/tmp/comparacel-astro-production-C5tpIs.tar.gz`, SHA256
`9f4700d81bc26dd976dd754e8d170911dc272ca0f5a6fc26cd506b733f9876f0`,
conferido no servidor antes da ativação. A release anterior
`20261101T131919Z-production` e seu ambiente foram preservados para reversão.

`PageLoadingShell.astro` mostra placeholders antes das props das ilhas e
`page-loading.ts` cobre a espera pela navegação interna e pela busca. Prévias
com resposta HTTP pausada passaram em 1440, 390 e 320 pixels, incluindo links
hash, histórico e ausência de JavaScript. Aceitação pública: home, catálogo e
produto em três larguras (nove combinações), sem erros de hidratação ou overflow;
o skeleton desaparece quando o conteúdo principal chega. Sessão e redirecionamento
Google conferidos. Resultados em `reports/page-loading-production/validation.json`.

## GTM, AdSense e eventos restaurados — 01/11/2026

Release `20261101T131919Z-production`, serviço `comparacel-astro-4432`.
Reversão para `20261101T130605Z-production` preservada; o serviço anterior
na porta 4433 foi parado após as checagens HTTP. Pacote
`/tmp/comparacel-astro-production-nfuJvs.tar.gz`, SHA256
`472d039afb94f11d766fab13730b909ede71074245da80a3e60ea5654fa6bb37`,
conferido no servidor antes de ativar. Nenhuma alteração de banco ou de
credenciais foi necessária.

Os dois layouts Astro voltam a incluir o GTM `GTM-PN53J4BW`, seu fallback
sem JavaScript e o AdSense `ca-pub-3752361675797235`, conforme a release Next
preservada. A Google tag `G-L77LG1KMS4` continua configurada no próprio GTM;
nenhuma segunda instalação GA4 foi criada. O Firebase Analytics estava
desativado e não foi reativado. `ads.txt` foi conferido. O suporte à meta
`GOOGLE_SITE_VERIFICATION` foi restaurado, sem inventar token ausente no ambiente.

Aceitação pública aprovada em home, catálogo, produto real e blog: um loader
GTM e um AdSense por documento, um `comparacel_page_view`, impressões e cliques
com loja/posição preservados, links afiliados intactos e fallback sem JavaScript
correto. O navegador intercepta os provedores para não enviar conversões de teste;
um download separado confirmou HTTP 200 dos dois scripts públicos. O recebimento
de eventos no painel GA4 não foi verificado. Relatórios em
`reports/integrations-production/validation.json` e `reports/integrations/providers.json`.

## Skeletons publicados — 01/11/2026

Release `20261101T130605Z-production`, serviço `comparacel-astro-4433`, ativo,
habilitado no boot e com zero reinícios na conferência. Reversão para
`20261101T124901Z-production` preservada no backup indicado no início do documento.
Pacote `/tmp/comparacel-astro-production-s6JxAh.tar.gz`, SHA256
`a41dca214b0331980d6c69343e71e1412ae7f1418b86f130e9f164a56092785a`,
conferido no servidor antes de ativar.

Skeleton nativo do daisyUI nos estados pendentes de conta, itens salvos,
consultas de comparações, estatísticas e imagem do produto. Sem atraso
artificial; animação reduzida conforme preferência do sistema e alternativas
acessíveis. Validação local detalhada em `svelte-interface.md`.

Checagens HTTP da candidata e da origem pública aprovadas antes de encerrar a
versão anterior. Aceitação Chromium em home, conta, comunidade e produto real,
nas larguras 1440, 390 e 320 pixels: 12 combinações aprovadas, sem erros de
hidratação ou overflow. Sessão anônima e redirecionamento Google aprovados.
Capturas e resultados em `reports/skeleton-production/validation.json`.

## Página de produto publicada — 01/11/2026

Release `20261101T124901Z-production`, serviço `comparacel-astro-4432`, ativo,
habilitado no boot e sem reinícios na conferência. A versão anterior
`20261101T121424Z-production` está preservada; seu serviço na porta 4433 foi
parado e desabilitado após a troca.

Pacote `/tmp/comparacel-astro-production-dmYrJK.tar.gz`, SHA256
`b5578d811d2fd37fb16f90298770284b8501da4780b4e3db767dfd756dd12b4b`,
conferido antes da extração. Inclui galeria com ampliação, resumo de ofertas,
filtro por versão e histórico com resumo lateral. Nginx validado e verificações
HTTP da candidata e do domínio público aprovadas antes de encerrar a versão
anterior. Nenhuma migração de banco executada.

Aceitação Chromium: dez rotas em 1440, 390 e 320 pixels, 30 combinações
aprovadas, sem erros de hidratação ou overflow. Sessão anônima 200 e início do
login Google 307. O teste intercepta contadores de visitas e engajamento.
Resultados e capturas em `reports/product-production/validation.json`.
O login interativo com conta Google não foi executado.

## Remoção do Next no código — 01/11/2026

O roteador Astro carrega as rotas de `server/api`, preservando métodos,
parâmetros dinâmicos, cookies OAuth, status, corpo e validação de origem.
Métodos incompatíveis retornam 405 com `Allow`; caminhos desconhecidos retornam
404 e parâmetros com percent encoding inválido retornam 400. HEAD e OPTIONS
são atendidos sem corpo. A unidade gerada por `activate-astro.py` não aponta mais
para a porta 3000 nem depende do serviço Next.

Os testes antigos de proxy passaram a executar o middleware Astro; os testes de
cache específicos do Next foram retirados com o cache que já havia sido removido.
Os testes de navegador antigos iniciam o standalone Astro. O teste de histórico
usa Vite em lugar do webpack embutido no Next. O empacotador rejeita dependências
`next` ou `@next` no runtime rastreado.

Validação local desta continuação:

- `npm run build` e `npm run typecheck`: aprovados.
- `npm test`: 362 aprovados, um ignorado, nenhuma falha.
- `npm test --prefix frontend-astro`: três aprovados, incluindo sessão,
  favoritos, comparação salva e logout, com backend simulado e segurança do
  navegador habilitada. O provedor Google é simulado; o callback Astro é real.
- `npx playwright test tests/price-history-ui.spec.ts`: aprovado em 1440,
  390 e 320 pixels, incluindo navegação por teclado e filtros.
- Pacote standalone gerado em `/tmp/comparacel-astro-production-rU7YeR.tar.gz`,
  com 2.297 arquivos rastreados, sem dependências Next. O rastreador informou
  48 avisos; a geração de pacote não substitui a validação da release no servidor.
- `npm run lint`: ainda acusa 15 erros e 18 avisos em código existente,
  principalmente catches vazios e expressões regulares; permanece pendente.

## Publicação autorizada — 01/11/2026

Release `20261101T050632Z-production`, serviço `comparacel-astro-4433`, ativo e
habilitado no boot, sem reinícios automáticos na conferência. Pacote SHA256
`2d53978cfbf5a96c99a0903b0285d787f4d0d8aa21cb5df91705443b11ea1e6b`,
conferido no servidor antes da ativação. Nginx validado e apontando para 4433.
A release anterior `20261101T044242Z-production`, na porta 4432, foi preservada.

`comparacel-frontend.service` foi parado e desabilitado, com porta 3000 fechada.
O timer de limpeza de cache Next também foi desabilitado. Os jobs Awin, busca
e limpeza agora usam `https://comparacel.com.br` e não dependem do serviço Next;
os três timers continuam ativos. O container de integrações já usava o domínio
público para invalidação de cache e foi preservado, assim como backend e banco.
Ambientes privados e diretórios anteriores foram mantidos para reversão.

As APIs passaram por 13 verificações antes e depois de parar o Next: sessão
anônima, leitura privada negada, origem inválida, administração sem sessão,
parâmetro inválido, proteção dos crons, HEAD, OPTIONS e invalidação de cache
com token de serviço. Não foram feitas escritas em contas ou catálogo nesses
testes. A validação pública no navegador passou nas 24 combinações de oito páginas
e três larguras (1440, 390 e 320 pixels), sem erros de hidratação ou overflow.
O início do login Google retornou o redirecionamento esperado. Resultados e
capturas em `reports/astro-production/validation.json`; login interativo real
não foi testado.

A sincronização agendada de busca alcança a API Astro, mas reporta
`updated:0, failed:50`. Os logs comprovam o mesmo resultado antes da publicação,
às 05:03–05:06 UTC, ainda no Next. A pendência de indexação foi preservada;
o status `Result=success` do serviço não significa que os itens foram indexados.

Backups de configuração:

- Troca da release/Nginx: `/var/www/comparacel-astro/before-production-20261101T050632Z`.
- Jobs, unidades e estado anterior à parada do Next:
  `/var/www/comparacel-astro/before-next-removal-20261101T050906Z`.

Procedimentos usados: `deploy/hetzner/activate-astro.py`,
`deploy/hetzner/verify-astro-apis.py` e `deploy/hetzner/retire-next.py`.
Para reverter também a retirada do Next, restaurar os scripts e unidades do
segundo backup, executar `systemctl daemon-reload`, iniciar/habilitar
`comparacel-frontend` e o timer anterior, e só então reverter a release/Nginx.
Uma release Astro antiga que usa proxy precisa do Next ativo para suas APIs.

## Publicação da interface Svelte — 01/11/2026

Release `20261101T054938Z-production`, porta 4432, com interface pública
inteiramente em Svelte, componentes daisyUI e Poppins hospedada localmente.
Home, catálogo, produto, comparação, rankings, conta, blog, stories, páginas
institucionais, login mobile e erros usam o mesmo cabeçalho e rodapé.
A integração React e seus componentes de compatibilidade foram retirados do
frontend. O pacote verificado contém 2.200 arquivos de runtime rastreados;
o empacotador confirmou ausência de React, React DOM e Next nessa árvore.

SHA256 do pacote `comparacel-astro-production-RvRXOv.tar.gz`:
`b4ff567978fc19b920bb203fd61c80fa615c9a073089a13c6a620bc1ea15f8b5`.
A candidata e o domínio público passaram por home, catálogo, categoria, produto,
blog, conta, sessão, robots e sitemap antes/depois da troca do Nginx.
O Next continua parado e desabilitado. Banco, backend e ambientes privados
foram preservados. Reversão de interface disponível na release
`20261101T050632Z-production` (porta 4433); configurações anteriores em
`before-production-20261101T054938Z`.

Validação local: 72 combinações de rota/largura aprovadas, checagem Svelte sem
erros/avisos, TypeScript aprovado, 362 testes de domínio aprovados (um ignorado),
três testes de integração aprovados e histórico Svelte aprovado em três larguras.
Arquitetura, evidências e comandos: [svelte-interface.md](svelte-interface.md).

### Correção do contrato do ranking

Release final `20261101T114802Z-production`, porta 4433. O ranking usa
`RankedProduct`, um resumo sem ofertas ou especificações. A primeira publicação
Svelte tentou usar o card de produto completo nessa rota e interrompeu o SSR.
`RankedProductCard.svelte` agora renderiza somente os dados existentes no ranking,
sem inventar ofertas. A fixture passou a conter produtos nesse contrato exato;
a regressão SSR, os três testes de integração e a checagem Svelte passaram.

O build corrigido foi aplicado sobre uma cópia da release Svelte com dependências
já verificadas, formando o pacote completo
`/tmp/comparacel-svelte-ranked-final.tar.gz` no servidor. SHA256:
`d4039d797816a17705cbb576207809c94607c098be2f9c7658fb0283b3665dfb`.
O build substituiu integralmente `dist/server` e `dist/client/_astro`, preservando
os assets e dependências da release anterior; não houve mudança de dependências.
`activate-astro.py` também passou a validar `/comunidade` e `/mais-acessados`
antes da troca de tráfego. As duas rotas e as demais verificações públicas
passaram após a ativação. Configuração anterior preservada em
`before-production-20261101T114802Z`.

### Ajuste de categorias longas no celular

Release ativa `20261101T120112Z-production`, porta 4432. A linha de categoria
mais número de visitas dos cards agora permite quebra de linha. O caso real
ocupava quatro pixels além do viewport de 320 pixels. A fixture foi ampliada
com uma comparação de categoria longa; comunidade e mais acessados passaram nas
seis combinações de duas rotas/três larguras. Evidências em
`reports/svelte-migration/ranking-fix/validation.json`.

Pacote final no servidor: `/tmp/comparacel-svelte-layout-final.tar.gz`, SHA256
`0629dabec753f7dc939ec20c28d595da9b4703aeeb88c4ef25a55c6bd17f9b35`.
Foi formado pelo runtime Svelte verificado da release anterior e pelo build
corrigido integral, sem mudança de dependências. Configuração anterior em
`before-production-20261101T120112Z`. As verificações de páginas, sessão,
robots e sitemap passaram na candidata e no domínio público.

Validação pública final aprovada: 30 combinações de dez páginas em 1440,
390 e 320 pixels, sem erros de hidratação nem overflow. As verificações incluem
cabeçalho e rodapé únicos, fonte Poppins, ausência de renderer React, imagens da
home e início do login Google. Evidências atualizadas em
`reports/astro-production/validation.json`. O fluxo Google interativo com uma
conta real não foi executado.

## Troca de fonte para Manrope

A pedido do usuário, Manrope variável substitui a Poppins em toda a interface.
A fonte e a licença OFL são servidas localmente. Títulos receberam pesos e
espaçamento menos carregados; preços usam algarismos tabulares. O logo se adapta
à largura disponível ao lado do login em telas pequenas.

Release `20261101T121424Z-production`, porta 4433. Pacote completo formado a
partir do runtime verificado da release anterior e do novo build com a fonte:
`/tmp/comparacel-manrope-final.tar.gz`, SHA256
`df87b80c9446ca3025b5b77d98a0e93c9ffd9d50b7d76712142b7acc71ff4130`.
A candidata e o domínio público passaram nas verificações de páginas, APIs,
robots e sitemap. Release anterior `20261101T120112Z-production` preservada;
configurações em `before-production-20261101T121424Z`.

Build e revisão local aprovados: quatro rotas em três larguras (12 verificações),
mais seis verificações do cabeçalho. Evidências em `reports/manrope/`.

## Compilar e validar

```bash
CATALOG_PREVIEW_FILE= CONTENT_PREVIEW_FILE= npm run build --prefix frontend-astro
npm test --prefix frontend-astro
node frontend-astro/scripts/package-release.mjs
```

O pacote contém o build e as dependências de runtime rastreadas. Não inclui
arquivos de ambiente ou snapshots privados. Os caminhos de fixtures e as
credenciais Go são lidos exclusivamente do ambiente do processo no servidor.
Configure as mesmas variáveis explicitamente no processo para uma prévia local.

## Ativação e atualização

Enviar o arquivo informado pelo empacotador e
`deploy/hetzner/activate-astro.py` ao servidor. Executar o script Python como root,
passando o caminho do pacote. O script alterna entre as portas 4432 e 4433 nas
atualizações e recusa sobrescrever um serviço candidato ainda ativo.

Ele cria uma release separada, inicia `comparacel-astro.service` na primeira
publicação (4432) ou `comparacel-astro-<porta>.service` nas seguintes, usando o
ambiente privado já existente, e verifica páginas,
catálogo real, sessão anônima, robots e sitemap antes de mudar o Nginx.
Em falha, restaura o roteamento anterior. Em sucesso, habilita o novo serviço no
boot, aponta `/var/www/comparacel-astro/current` para a release publicada e só
então para e desabilita o processo anterior.

O mapa `/etc/nginx/conf.d/comparacel-astro-preview.conf` passa a usar 4432
na primeira publicação, como padrão e para o antigo cookie `astro`; nas seguintes
usa a porta da nova release. As entradas de prévia existentes
continuam redirecionando para a home. O cookie deixa de ser necessário.

`PREVIEW_MODE=false` permite a indexação pública. Conta, pesquisas e demais
páginas com restrições próprias mantêm suas diretivas de indexação.

## Verificação pública

```bash
node frontend-astro/tests/production.browser.mjs
```

Valida oito rotas em 1440, 390 e 320 pixels, hidratação, ausência de overflow,
logo fornecida pelo usuário, sessão anônima e redirecionamento Google.
Produz capturas e JSON em `reports/astro-production/`. Não faz gravações no
catálogo ou conta e intercepta contadores de visita/engajamento.
O fluxo Google com uma conta real exige uma sessão interativa do usuário.

## Reversão

O diretório `/var/www/comparacel-astro/before-production-<data>` preserva
`map.conf`, `nginx.conf` e `state.json`. Para voltar à release anterior, iniciar e
habilitar primeiro o `previousService` registrado em `state.json`, se existir.
Restaurar os arquivos de configuração
nos respectivos caminhos em `/etc/nginx`, executar `nginx -t` e recarregar
Nginx. Conferir home e sessão antes de parar a nova release. Para voltar ao Next,
o mapa precisa usar `default 3000;` e o serviço `comparacel-frontend` deve estar
ativo. Nenhuma migração de banco
é feita pela publicação do frontend.
Ao reverter entre releases Astro, atualizar também o symlink `current` para o
diretório indicado no `WorkingDirectory` do serviço restaurado, sem o sufixo
`/frontend-astro`.

Para releases seguintes, iniciar a versão candidata em porta separada, validar,
trocar o mapa com backup e só depois parar o processo anterior. Preservar a
release anterior e a compatibilidade das APIs durante a janela de reversão.

## Rodapé e ranking visual — 01/11/2026

Release `20261101T141718Z-production`, serviço `comparacel-astro-4432`.
Rodapé com proporções da referência, banner e adaptação móvel. A página
`/mais-acessados` recebeu hero com mascote, filtros de categoria e busca,
ordenação por popularidade/preço/nome e cards numerados com favoritos reais.
O ranking preserva visitas de todo o período; não inventa avaliações ou
métricas dos últimos 30 dias. Newsletter e perfis sociais não configurados
continuam ausentes.

Build, Svelte check e cinco testes passaram. Navegador local aprovou seis
larguras de 320 a 1769 pixels, busca, ausência de overflow e erros JavaScript.
Evidências em `reports/popular-layout/`. Ativação conferiu páginas, produto,
sessão anônima, robots e sitemap na candidata e no domínio público.
Pacote `/tmp/comparacel-astro-production-PAZXEt.tar.gz`, SHA256
`68ea2991923fd357497ef8e9a85bd9c36c970fbdf1bcec35fd435526d6c8307e`.
Release anterior `20261101T133608Z-production` preservada para reversão.

## Blog, comparações e tabela individual — 01/11/2026

Release `20261101T142939Z-production`, porta 4432. Blog com hero,
categorias, três destaques, arquivo paginado, busca local nos artigos
publicados e barra lateral. Sem estatísticas de leitura ou newsletter fictícias.
A paginação e as URLs de categoria permanecem preservadas.

`/comunidade` usa cards com dois produtos, categorias, busca, período
e carregamento de páginas pela API existente. Dados SSR iniciais são
preservados até uma alteração dos filtros, evitando uma requisição duplicada.
Comparações individuais possuem navegação por seções, produtos lado a lado,
ofertas em cards e tabela de quatro colunas. Critérios numéricos, links afiliados,
favoritos, compartilhamento, revisão de identidade e diferenças permanecem
ligados aos dados existentes. Não foram inventadas avaliações ou recomendações.

Correção de largura do ranking: conteúdo e trilha de categorias respeitam
min-width:0 e tracks minmax(0,1fr), inclusive com muitas categorias reais.
Build e Svelte check sem avisos; cinco testes de regressão passaram.
Navegador local aprovou 16 combinações de quatro páginas em 1440/768/390/320,
busca editorial e filtro de diferenças, sem overflow ou erros JavaScript.
Relatórios em `reports/discovery-layout/`. Ativador aprovou páginas públicas,
produto real, sessão, robots e sitemap antes e depois da troca de tráfego.
Build enviado em `/tmp/comparacel-discovery-layout.tar.gz`, combinado no servidor
com o runtime verificado da publicação do rodapé, sem novas dependências.
Reversão: `before-production-20261101T142939Z`; release anterior preservada.

Aceitação pública da release `20261101T142939Z`: 16 combinações
de blog, comunidade, comparação individual real de iPhones e ranking, em
1440/768/390/320 pixels, sem overflow ou erros JavaScript. Registro em
`reports/discovery-layout/production.json`.

## Layout dos artigos do blog — 01/11/2026

Release `/var/www/comparacel-astro/releases/20261101T163818Z-production`,
serviço `comparacel-astro-4433`, porta 4433. Blocos de produto compactos,
foto e logos com dimensões limitadas, menor oferta ativa destacada e acesso
às demais ofertas pela ficha. Coluna lateral acompanha a leitura no desktop;
layout móvel sem rolagem horizontal. Links e atributos de afiliado preservados.

Build e Svelte check aprovados; navegador local validou 1440/1920/390/320 px.
Patch `/tmp/comparacel-blog-layout-code.tar.gz`, SHA256
`bb72dadc5c6f5074c3f3b3a2d17cb74468c641ece116d276c1a67364020f94d2`,
conferido no servidor e combinado com o runtime da release
`20261101T144543Z-production`, sem alterações nas dependências.
Ativador aprovou páginas, produto, sessão, robots e sitemap na candidata e
no domínio público. Reversão em `before-production-20261101T163818Z`;
release anterior preservada.

Aceitação pública do artigo de consoles aprovada em 1440/1920/390/320 px,
sem overflow ou erros JavaScript, com no máximo uma oferta por bloco e
atributo sponsored preservado. Capturas e relatório em
`reports/blog-layout-production/`.

## API Flutter — pacote preparado em 05/11/2026, ainda não publicado

A tentativa de conexão SSH ao servidor foi bloqueada pelo ambiente local (`socket: Operation not permitted`). Nenhuma alteração foi enviada ou ativada em produção nesta etapa.

Pacote standalone pronto: `/tmp/comparacel-mobile-api-production.tar.gz` (108.404.796 bytes; 2.309 arquivos). SHA256: `7bf3ee89dd5371edf9b39820c205b3b8ab8a2dde107f9b1e96dbc95a860829a8`. Build e dependências rastreadas foram empacotados sem arquivos `.env*` ou credenciais OAuth locais. O empacotador concluiu o rastreamento/cópia, mas o subprocesso `tar` foi bloqueado; o mesmo diretório preparado foi compactado com `tarfile` do Python.

Para concluir em um terminal com rede e acesso SSH:

```bash
bash /home/neviton/code/comparacelnew/deploy/hetzner/publish-mobile-api.sh
```

O script confere o checksum local e remoto, usa o ativador Astro existente e depois executa `scripts/verify-mobile-production.py` no servidor. A validação pública consulta apenas catálogo e detalhes: conta produtos, confere CORS, ficha técnica, ofertas/links de afiliado e contrato do histórico, sem abrir anúncios nem gravar no catálogo. Script shell e sintaxe Python validados localmente; a validação em produção permanece pendente.
