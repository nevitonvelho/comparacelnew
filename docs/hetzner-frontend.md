# Frontend ComparaCel na Hetzner

## Integração Awin em 23/10/2026

- Frontend: release `20261023-awin-rag`, mantendo Next.js **16.4.3**. API Laravel permanece em `20261023-google-login`. Reversão do frontend disponível em `20261023-awin-catalog-match`.
- Painel em `/admin?secao=integrations`: programas aprovados KaBuM, Arno e Bemol, vínculo de lojas, geração oficial de links, inclusão de ofertas em fichas existentes e busca/importação de feeds. Acesso exige `import.manage`; gravações também exigem a permissão correspondente para lojas ou produtos, origem válida e revisão atual da ficha.
- Configuradas somente no ambiente privado do servidor: `AWIN_PUBLISHER_ID`, `AWIN_API_TOKEN` e `AWIN_FEED_KEY`. O pacote exclui `.env*`; URLs privadas de download e credenciais não são retornadas pelo painel. Backup do ambiente anterior em pasta privada de preparação do deploy.
- Feeds validados nesta publicação: KaBuM **4.853** produtos com atualização recente; Arno **124**, com atualização de maio/2026, bloqueado para inclusão e atualização automática de preços. Bemol sem feed disponível. Catálogos mudam ao longo do tempo; a interface mostra a data e bloqueia feeds com mais de 48 horas.
- Importar cria um **rascunho**, sem publicação automática. Vincular a ficha existente preserva suas outras ofertas e conteúdo editorial; exige conferência de modelo, variante e disponibilidade. Novos vínculos não são escolhidos por aproximação de título.
- `comparacel-awin-sync.timer` executa a cada hora, aos **13 minutos e 17 segundos UTC**; serviço chama a rota privada usando o `CRON_SECRET` existente. Script em `shared/awin-sync.mjs`, fontes em `deploy/hetzner`. Só atualiza ofertas já vinculadas ao feed, sem criar produtos. Feed antigo ou vazio não substitui preços; anúncio removido ou indisponível oculta a oferta vinculada. Estoque desconhecido não reativa oferta anteriormente oculta.
- Validação: 39 arquivos de testes Node, TypeScript, lint das alterações, build de produção e sete testes Chrome (Awin, sessão e painel), com repetição do teste Awin após ajuste visual no celular. Prévia do servidor retornou home 200 e rotas privadas 401 sem credenciais; cron autenticado habilitado, zero falhas e nenhuma alteração de produto. Nenhum produto de teste foi inserido no catálogo real.
- Após a troca, `check-blog-production.mjs` aprovado no domínio público em desktop e celular; rotas Awin sem sessão retornaram 401, início do login Google 307 e serviço periódico terminou com `Result=success`, zero falhas. Próxima execução conferida no timer instalado.

### Busca de correspondências e prevenção de duplicados

- `/admin?secao=integrations` ganhou recuperação de candidatos do catálogo para os feeds, combinando EAN, marca/modelo e comparação de títulos. Correspondências exatas e únicas podem ser vinculadas em lote após confirmação. Na página de resultados, Gemini recebe até 20 anúncios e seus candidatos recuperados para sugerir correspondências com explicação e confiança. Sugestões de IA pedem revisão e nunca gravam ofertas sozinhas.
- A análise em lote assina cada candidato no servidor, vincula até 50 fichas por chamada e confere novamente a revisão do produto, preço e versão do feed. Não usa sugestão ambígua para gravar. Criar rascunho com EAN, marca/modelo ou marca/nome já existente é bloqueado e orienta a reutilizar a ficha.
- Auditoria do catálogo aponta grupos com EAN, marca/modelo ou marca/nome repetidos. Ela não mescla fichas; confira os grupos antes de corrigir.
- A RAG recupera até três candidatos por anúncio usando os dados do catálogo e consulta o Gemini para ordenar e explicar as sugestões de até 20 anúncios por vez. Não usa embeddings vetoriais. A IA não salva oferta; a revisão humana continua obrigatória. Só códigos exatos e únicos entram no vínculo em lote.
- Nova compilação de produção aprovada depois da mudança; TypeScript e ESLint das alterações aprovados. Prévia do servidor e rotas sem sessão conferidas antes da troca; produção retorna home e catálogo 200 e mantém rotas administrativas 401. A RAG depende de `GEMINI_API_KEY` configurada no ambiente privado; nenhuma oferta foi alterada durante o deploy.

### Conferência da importação KaBuM e home em 23/10/2026

- Consulta direta à base: 3.095 fichas vinculadas à KaBuM, sendo 2.697 ativas, em 20 categorias. O feed consultado contém 4.853 anúncios; esses números não significam que o feed inteiro foi importado.
- A home ainda servia HTML antigo (`x-nextjs-cache: HIT`), com somente quatro referências Awin no catálogo serializado. Renovar apenas o Data Cache e reiniciar o serviço não atualizou a página pré-renderizada.
- Entradas `public-catalog` do Data Cache foram movidas para backup privado no servidor. Executado cron Awin autenticado sem falhas e sem alterações de ofertas; a home foi então regenerada pela revalidação interna autenticada do Next, que respondeu `REVALIDATED`.
- Validação final no domínio público: HTTP 200 e links visíveis para produtos KaBuM, incluindo placa-mãe MSI MAG X870, protetor Clamper, Mario Kart 8 Deluxe e teclado Rise Mode. Nenhum produto foi criado ou ativado nesta conferência; os registros já existiam. Nenhuma nova release foi publicada.

### Correção das imagens KaBuM em 23/10/2026

- Release publicada: `20261024-kabum-images`; reversão: `20261023-awin-rag`. A prévia retornou home 200 e APIs privadas 401 antes da troca. Ambiente privado preservado.
- Causa: imagens do feed usavam HTTP nos hosts `images[0-9].kabum.com.br`; o importador rejeitava o protocolo e criava fichas sem imagem. `allowedImportFetchUrl` agora promove somente os hosts KaBuM permitidos para HTTPS. Teste de regressão cobre hosts numerados e domínio impostor.
- Recuperadas 3.091 imagens ausentes nas fichas existentes: download limitado e validado, conversão WebP até 1.000px, upload para a mídia Laravel, atualização transacional apenas da imagem e revisão, com auditoria. Nenhuma ficha com imagem foi sobrescrita. Lote concluído sem falhas; registros operacionais privados em `/root/comparacel-kabum-import`.
- Catálogo invalidado e home regenerada com resposta `REVALIDATED`. Chrome confirmou imagens carregadas (`naturalWidth > 0`) em três cards KaBuM na home, sem erros JavaScript; capturas desktop/celular locais em `/tmp/kabum-images-home.png` e `/tmp/kabum-images-mobile.png`. Imagem de mídia e otimizador Next retornaram 200.
- Validação de código: 39 arquivos Node aprovados, ESLint do arquivo alterado e build de produção aprovados. O smoke geral `check-blog-production.mjs` excedeu o timeout de 15 segundos em `networkidle` na home; a verificação específica de imagens passou.

### Logo KaBuM nos cards de oferta

- Release `20261024-kabum-logo`, com reversão em `20261024-kabum-images`. Logo horizontal ampliada de 30px para um espaço de 104 × 32px nos cards de oferta, preservando proporção. Build aprovado; prévia home 200 e API privada 401.
- Revisão de escopo do catálogo solicitada pelo usuário: acessórios simples aparecem em categorias amplas (suportes em Televisões, bases com cooler em Notebooks, reposição em Aspirador de Pó). Proposto retirar da vitrine cabos, adaptadores simples, suportes, peças de reposição, software e gift cards, preservando aparelhos comparáveis. A seleção foi posteriormente aprovada e aplicada; ver a seção de curadoria abaixo.

### Curadoria do catálogo aprovada em 23/10/2026

- Publicada a release `20261024-curated-catalog`; reversão de código em `20261024-kabum-logo`. Prévia validada: 2.445 produtos públicos, zero itens excluídos e zero categorias divergentes, home 200 e API privada 401. Cron autenticado sem falhas ou mudanças em ofertas; cache invalidado e home com resposta `REVALIDATED`. Reverter somente o código não desfaz a curadoria da base; usar os backups para eventual restauração dos campos alterados.
- O usuário aprovou aplicar o recorte à vitrine. Foram desativadas 769 fichas e corrigidas as categorias de 357 fichas (350 na primeira passagem, sete eletrodomésticos na conferência final). Nenhuma ficha ou oferta foi apagada. Três categorias sem produtos ativos foram ocultadas da home.
- Removidos da publicação acessórios simples, cabos, adaptadores, suportes, consumíveis, kits de reposição, software, gift cards e jogos avulsos. Mantidos aparelhos e produtos com características úteis para comparação, incluindo periféricos, componentes principais, armazenamento, cadeiras e equipamentos de rede.
- Criadas as categorias Smartwatches e Consoles e controles. Corrigidos, entre outros, relógios em Celulares, memórias de notebook em Notebooks, headsets em categorias de aparelhos compatíveis e scanners em Computadores.
- Política em `lib/catalog-curation.ts`: identifica o item principal no início do título, preserva títulos editoriais não reconhecidos e exige tipo reconhecido para novas fichas de feed. `saveAdminProduct` e `setAdminProductActive` bloqueiam a publicação dos itens excluídos. Importação Awin atribui a categoria pelo tipo reconhecido.
- Backups completos das fichas alteradas, categorias e configuração da home em `/root/comparacel-kabum-import/curation-backup-*.json`, com permissão 0600. Alterações transacionais com revisão e auditoria, zero conflitos e zero falhas. Os arquivos `curation.log` e `curation-final.log` registram os dois lotes.
- Build, TypeScript, ESLint dos arquivos alterados e 40 arquivos de testes Node aprovados, incluindo regressões de classificação e bloqueios de publicação pelo editor e status. Chrome em produção: home, catálogo e Smartwatches com cards; desktop e celular sem overflow ou erros JavaScript. API pública confirmou 2.445 produtos, zero itens excluídos e zero categorias divergentes. Capturas locais em `/tmp/curated-home.png`, `/tmp/curated-catalogo.png`, `/tmp/curated-smartwatches.png` e `/tmp/curated-mobile.png`.

### Complemento das fichas técnicas KaBuM em 24/10/2026

- Release final publicada: `20261024-awin-specifications-v2`. Home regenerada (`REVALIDATED`), saúde pública da API 200, cron Awin sem falhas ou alterações de ofertas, frontend e timer de cache ativos. Conferência final com o backup confirmou exatamente 1.898 fichas e 5.880 campos adicionais, com todos os campos anteriores preservados. Disco com cerca de 9,8 GB livres após a publicação.
- Diagnóstico: o importador Awin criava somente EAN e MPN; 1.924 das 1.928 fichas ativas com oferta KaBuM não tinham características técnicas adicionais. O feed contém título e descrição, mas não uma tabela técnica estruturada. A página de produto KaBuM retornou 403 na consulta direta; nenhum bloqueio foi contornado.
- `lib/awin-specs.ts` extrai somente características explícitas, com regras por categoria, prioridade para o título, decodificação de entidades, tratamento de ausência/negação e distinção entre RAM instalada e limite de expansão. Não usa IA paga, não supõe atributos ausentes e não atribui critério automático de superioridade aos números. Novos rascunhos Awin passam a receber esses campos e a evidência fica vinculada à origem da importação.
- Complementadas 1.898 fichas com 5.880 campos, preservando especificações existentes, identificadores, imagens, preços, links, ativação e conteúdo editorial. Origem e trecho extraído registrados em `awinSpecsEnrichment`; backups completos e logs em `/root/comparacel-kabum-import/specs-backup-*.json` e `specs-enrichment.log`, sem falhas ou conflitos. Na revisão final, restringida a detecção de chips Apple aos aparelhos correspondentes para não interpretar o modelo MSI Thin A15 como processador. Revisão registrada em `processor-review-backup.json` e `apple-processor-restore-backup.json`.
- São complementos parciais: 106 produtos não têm dados técnicos reconhecidos no feed além de identificação/cor e precisam de outra fonte. Lista em `reports/kabum-fichas-pendentes.csv` e no relatório privado `specs-pending-review.json`. Não declarar todas as fichas completas.
- A leitura administrativa sem limite ultrapassou os 128 MB do PHP após o aumento dos documentos. `lib/laravel-database.ts` agora pagina leituras sem limite e com ordenação por ID em blocos de 100, preservando filtros, projeções, limites explícitos e ordenações personalizadas. Validação real de catálogo e dashboard: 3.687 fichas lidas e 20 eventos de auditoria, sem erro.
- Durante as publicações, caches de releases inativas encheram o disco e bloquearam commits de sessões na API. Removidos apenas pacotes temporários e caches regeneráveis inativos; banco, mídia, código de reversão e backups foram preservados. A API voltou a responder e o disco ficou com cerca de 11 GB livres. Corrigida a limpeza existente de páginas: mantém retenção de 60 minutos e execução a cada 15 minutos, abrangendo agora todas as releases, e não apenas `current`. Unidade validada e executada com `Result=success`.
- Auditorias das rotinas foram normalizadas para o tipo timestamp esperado pelo painel, com backup privado do formato anterior. Nenhum dado de conta foi alterado.
- Validação: 41 arquivos de testes Node aprovados; testes adicionais de CPU, Apple, paginação e ordenação aprovados; ESLint, TypeScript e build de produção aprovados. Chrome confirmou especificações em notebook, monitor e smartwatch, além da comparação entre dois monitores no celular, sem erros JavaScript ou overflow. Capturas em `/tmp/kabum-specs-*.png`.

## Atualização de segurança em 23/10/2026

- Frontend publicado na release `20261023-security-dependencies`, com Next.js e eslint-config-next **16.4.3**. A API permanece na release `20261023-google-login`.
- Corrigidas dependências transitivas: `@grpc/grpc-js` **1.14.6** e `uuid` **11.1.1** no `gaxios`, por overrides explícitos. Firebase continua na versão principal 12, preservando o fluxo legado do aplicativo. Zod de desenvolvimento atualizado para **4.6.7** no lockfile.
- A auditoria completa local e a auditoria de produção no servidor retornaram **zero vulnerabilidades conhecidas** na consulta de 23/10/2026. Evidência do servidor: `/root/comparacel-security-production-audit-20261023.json`. O resultado é da consulta nessa data e deve ser reavaliado nas próximas atualizações.
- Build de produção aprovado, 37 arquivos de testes Node e seis testes Chrome aprovados, incluindo sessão, logout e painel desktop/celular. Acesso Firebase Admin conferido sem alteração de contas. No servidor, validados state, PKCE, cookies seguros, rejeição de origem estrangeira e proteção administrativa.
- Após publicação: home 200, início do OAuth 307 e painel sem sessão 401. Chrome confirmou o formulário oficial do Google, sem erros JavaScript no site ou chamadas de autenticação Firebase nesse fluxo.
- O pacote inclui o `package-lock.json` auditado e exclui `.env*` e caches de execução. Ambiente, credenciais, API, contas e vínculos foram preservados. A prévia interna foi encerrada após a troca.
- Release anterior disponível para reversão técnica: `20261023-google-login`, que contém o Next.js anterior; preferir manter a versão corrigida em operação. A limpeza periódica continua apontando para `current`.

## Incidente em 23/10/2026, 21:16–21:21 UTC

- O disco raiz de 38 GB chegou a 100%. O cache regenerável em `current/.next/server/route-cache` ocupava 23 GB. Remover somente arquivos desse cache com mais de 60 minutos liberou 22 GB; o disco voltou a 40% de uso.
- Instalados e ativados `comparacel-page-cache-cleanup.service` e `.timer`, reproduzidos em `deploy/hetzner`. A cada 15 minutos, o serviço remove arquivos de páginas regeneráveis com mais de uma hora. Não remove o build, ofertas, banco, imagens ou credenciais. A execução inicial terminou com sucesso.
- A zona DNS autoritativa passou a usar `hydrogen.ns.hetzner.com`, `helium.ns.hetzner.de` e `oxygen.ns.hetzner.com`. As instruções antigas sobre administração na Vercel abaixo são históricas. Na verificação, `api.comparacel.com.br` retornou NXDOMAIN, e `www` era um CNAME incorreto para `comparacel.com.br.comparacel.com.br`.
- DNS público corrigido pelo usuário após o incidente: `api A 89.167.61.211` e `www A 89.167.61.211`, confirmados no autoritativo Hetzner e em `1.1.1.1`. O A principal já estava correto.
- Para recuperar a comunicação interna do frontend sem aguardar o DNS, adicionada a `/etc/hosts` a entrada temporária `89.167.61.211 api.comparacel.com.br`. Usar o IP público mantém a proteção do otimizador de imagens contra endereços privados. Backup anterior: `/etc/hosts.before-comparacel-dns-recovery-20261023`. O certificado HTTPS continuou validado, `/up` da API e `/api/blog` do frontend retornaram 200. Remover a entrada temporária após corrigir e validar o DNS público. A configuração cloud-init pode recriar `/etc/hosts` em um reboot.
- A tela “This page couldn’t load” também foi reproduzida no Chrome, com erro React 412 e HTTP 200. Após esvaziar os arquivos restantes de `route-cache` com o serviço parado e reiniciar o frontend, a home voltou a renderizar seu conteúdo e título corretos, sem erros JavaScript.
- Validação final: `node scripts/check-blog-production.mjs` aprovado, incluindo navegação desktop e celular, catálogo, produto, comparação, blog, artigo e proteções das APIs administrativas. Imagem otimizada via `/_next/image` e saúde da API retornaram 200 com a resolução temporária pelo IP público. Isso não substitui a correção pendente dos registros DNS públicos.
- Após a correção DNS, removida a entrada temporária de `/etc/hosts` e limpo o cache do resolvedor. Consulta ao DNS local `127.0.0.53` confirmou o A correto sem entrada em hosts; home, `/api/blog` e saúde da API retornaram 200. `https://www.comparacel.com.br` retornou 301 para `https://comparacel.com.br/`. A pendência de DNS foi resolvida.

Migração executada em 23/10/2026. O Next.js principal, incluindo blog, painel e rotas `/api` do frontend, roda junto da API Laravel no servidor existente. O DNS atualmente é administrado na Hetzner; as referências à Vercel abaixo descrevem a configuração original da migração.

## Acesso e serviços

- Servidor: `89.167.61.211`, usuário SSH `root`, chave local `~/.ssh/hetzner_comparacel`.
- Node.js do servidor: `v24.22.0`, executável `/usr/local/bin/node`.
- Frontend: `/var/www/comparacel-frontend/current`, serviço `comparacel-frontend.service`, usuário `www-data`, porta `127.0.0.1:3000`.
- Release atual: `/var/www/comparacel-frontend/releases/20261023-security-dependencies`. A API usa a release `20261023-google-login`; autenticação em `docs/retomada-autenticacao-google.md`.
- Ambiente protegido: `/var/www/comparacel-frontend/shared/production.env`, proprietário `root:www-data`, modo `0640`. Não imprimir nem versionar esse arquivo.
- Nginx: `/etc/nginx/sites-available/comparacel-frontend`, habilitado em `sites-enabled`.
- Logs: `journalctl -u comparacel-frontend`; Nginx em `/var/log/nginx/comparacel-frontend.*.log`.
- Limpeza diária: `comparacel-cleanup.timer`, às **06:17 UTC / 03:17 na Bahia**, autenticada por `CRON_SECRET`. A unidade está habilitada; a execução normal deve ser acompanhada pelo journal após o primeiro horário agendado.
- Cron antigo desativado nas configurações do projeto Vercel; removido também de `vercel.json`.

As configurações reproduzíveis ficam em `deploy/hetzner`. O serviço usa reinício automático, encerramento gracioso e limite de heap JavaScript de 768 MiB. Esse limite não limita o RSS total nem a memória dos processos Chromium.

## DNS e HTTPS

Registros adicionados na zona `comparacel.com.br`:

| Nome | Tipo | Destino | ID Vercel |
| --- | --- | --- | --- |
| @ | A | 89.167.61.211 | rec_71cfc9b04e6cefde8df7c8b2 |
| www | A | 89.167.61.211 | rec_f2cd152818993e4bf1847c06 |

O registro existente `api` continua apontando para o mesmo servidor. Nenhum AAAA foi encontrado para o domínio principal ou `www` após a troca. `www` redireciona para `https://comparacel.com.br`.

O resolvedor público 1.1.1.1 confirmou os dois A novos. O resolvedor do servidor ainda retornou a Vercel em uma checagem posterior: caches recursivos podem manter o destino antigo durante a propagação. Por isso o deploy antigo permanece disponível.

Certificado em `/etc/letsencrypt/live/comparacel.com.br/`, emitido inicialmente por DNS antes da troca de tráfego. Depois da troca, `certbot reconfigure` migrou para validação HTTP por webroot `/var/www/html`, com simulação de renovação bem-sucedida e deploy hook `systemctl reload nginx`. A porta 80 preserva `/.well-known/acme-challenge/`.

O projeto Vercel `comparacelnew` foi preservado para reversão, com cron desativado. A hospedagem antiga e o DNS são configurações distintas. Esta migração não altera o plano de cobrança da conta Vercel nem cancela cobranças anteriores. Antes de pausar o deploy antigo, considerar caches DNS que ainda possam apontar para a origem anterior.

## Credenciais e navegador

As variáveis exportáveis vieram da produção Vercel. Segredos protegidos contra exportação foram preenchidos pelas configurações locais existentes; o cookie Laravel mantém o nome padrão. A credencial Firebase usa JSON válido da conta de serviço local; não copiar JSON com aspas escapadas indevidamente da exportação de ambiente. O cron recebeu segredo próprio no novo servidor.

Foram conferidos: autenticação da conta de serviço Firebase, token interno Laravel, correspondência do cliente OAuth e descriptografia da conexão salva do Search Console, e acesso ao modelo Gemini sem gerar conteúdo. Login Google interativo e geração real de artigos não foram automatizados.

Chromium instalado pela versão `1.63.0` do Playwright, com dependências do sistema:

- Instalador: `/var/www/comparacel-frontend/shared/browser/node_modules/playwright-core/cli.js`.
- `PLAYWRIGHT_BROWSERS_PATH=/var/www/comparacel-frontend/shared/browsers`.
- `XDG_CONFIG_HOME=/var/www/comparacel-frontend/shared/chromium-config`.
- `XDG_CACHE_HOME=/var/www/comparacel-frontend/shared/chromium-cache`.

Os diretórios XDG pertencem a `www-data`; são necessários para o Chromium iniciar com esse usuário. A inicialização foi testada sem consultar anúncios ou modificar ofertas. Em atualizações do Playwright, reinstalar a versão correspondente do navegador.

## Próximos deploys

1. Ler `AGENTS.md` e a documentação local do Next. Preservar as muitas alterações locais de outras tarefas, que ainda não foram commitadas.
2. Rodar `npm test` e `npm run build -- --webpack`. O build usa as variáveis `NEXT_PUBLIC_*` locais; elas devem corresponder à produção.
3. Empacotar `.next/standalone` junto com `public` e `.next/static` nos caminhos `public` e `.next/static` do pacote. Excluir qualquer `.env*`. Não enviar o repositório inteiro, credenciais locais ou exports de dados.
4. Extrair em um novo diretório de `releases`, com proprietário `www-data:www-data`. O build é feito localmente para poupar a memória do servidor.
5. Preservar o `production.env` existente. Trocar o symlink `current` de forma atômica e reiniciar `comparacel-frontend.service`.
6. Antes e depois de cada troca, conferir espaço livre e o resultado de `comparacel-page-cache-cleanup.service`. Em publicações sucessivas, remover somente os caches regeneráveis da release que ficou inativa, preservando seu build, código e dependências para reversão. Nunca extrair uma nova release com o disco quase cheio.
7. Validar `node scripts/check-blog-production.mjs` pelo domínio público. Credenciais podem ser verificadas com `deploy/hetzner/verify-runtime.mjs`, executado no servidor como `www-data` e com o EnvironmentFile do serviço.

O Next.js standalone pode construir `nextUrl` com o endereço interno. `lib/request-origin.ts` usa o Host preservado pelo Nginx e o protocolo do Next para validar origens e construir URLs de autenticação móvel, seguindo a abordagem já usada na sessão Laravel. O Nginx define `X-Forwarded-Proto`; não expor a porta 3000 publicamente.

## Validação realizada

- Build de produção concluído e 36 arquivos de teste aprovados.
- Catálogo retornou 520 produtos na checagem inicial.
- HTTPS válido; API administrativa sem login retornou 401 e origem externa retornou 403.
- Navegação desktop e celular passou antes e depois da troca: home, catálogo, produto, histórico, ofertas, comparação, blog, sitemaps e logo. Um artigo publicado estava disponível.
- Capturas em `test-results/blog-production`.
- Para conferir HTTPS diretamente na Hetzner durante a propagação: `BLOG_CHECK_ADDRESS=89.167.61.211 node scripts/check-blog-production.mjs`. Essa opção preserva o domínio no certificado, no Host e na origem do navegador, substituindo apenas a resolução DNS.
- Credenciais e inicialização do Chromium verificadas sem geração paga ou alteração de ofertas.

## Reversão

Para voltar uma release na Hetzner, apontar `current` para a release anterior e reiniciar o serviço. A primeira release `20261023-hetzner-initial` antecede a correção de origem; preferir um pacote já validado em reversões futuras.

Para voltar a hospedagem à Vercel, conferir primeiro que o projeto está ativo. Remover **somente** os dois registros A adicionados acima restaura os ALIAS padrão que continuam na zona. Manter o registro `api`. Se também for devolver a limpeza diária à Vercel, desabilitar o timer na Hetzner antes de reabilitar o cron antigo; restaurar sua definição em `vercel.json` em um novo deploy. Não executar os dois agendamentos simultaneamente.

## 24/10/2026 — correção de 502 por memória e custo de renderização

Release ativo: `/var/www/comparacel-frontend/releases/20261024-performance`. Anterior preservado: `20261024-awin-specifications-v2`. Pacote `/root/comparacel-performance-release.tgz`, SHA256 `86e1218668f95ba11242a44664c07168f4c861fccd2d6bae6958ee56b9bdf23c`.

Diagnóstico: Node esgotava heap de 768 MB e reiniciava, causando 502. Root layout serializava 10.805.414 bytes de catálogo completo por página. Cache de comparações com segmentos de URL maiores que 255 bytes falhava com ENAMETOOLONG. Após testes em prévia porta 3001, publicada redução do catálogo global para resumos (2.108.836 bytes, cerca de 80% menor), preservando fichas completas nos produtos e via initialPair nas comparações. Contagem specCount preserva ordenação e contadores de fichas. API pública `/api/catalog` agora entrega resumos; consumidores que precisem de fichas devem usar as páginas/dados individuais apropriados, não assumir specs completas nessa lista.

`lib/catalog-snapshot.ts` reúne leituras concorrentes em uma promessa, retém snapshot por até 5 segundos e descarta no invalidateServerCatalog; falhas não ficam memorizadas e invalidação impede publicação de carregamento antigo. Cache de dados Next de 30 minutos/tag continua existente. `cache-handler.cjs` estende o filesystem cache nativo, encurtando apenas componentes de caminhos locais longos com SHA256; mantém chaves/namespace de origem, metadados e invalidação nativos. Adapta também arquivos de segmentos RSC. Links de cartões e alternativas de produtos com prefetch=false evitam gerar páginas antes do clique.

Serviço com heap máximo 1.024 MB e LimitCORE=0; backup privado `/root/comparacel-frontend.service.before-memory-fix`. Nginx acrescenta text/x-component e application/manifest+json aos tipos gzip; backup `/root/comparacel-nginx.before-navigation-compression`. Redis NÃO instalado/configurado. MySQL preservado. Não houve migração para NoSQL.

Removido somente o route-cache regenerável da versão inativa anterior (11 GB). Código, banco, imagens e release de reversão preservados; disco com cerca de 13 GB livres após validações. Timer de limpeza dos caches de todos os releases continua ativo.

Verificação: 42 arquivos Node passaram; lint sem erros (aviso preexistente popup.js); build TypeScript/webpack passou. Testes novos cobrem coalescência/expiração/invalidação, resumos sem perda de identidade/preço, persistência/hit de comparação com URL/segmentos longos, isolamento de origem e invalidação por tag. Chrome real em produção: produto exato da imagem do usuário com 4 campos técnicos, comparação de 271 caracteres com 4 e 5 especificações completas, responsividade móvel após layout estabilizar, quatro respostas concorrentes 200, zero erros JS. POST de engajamento simulado corretamente no navegador para não inflar estatísticas. Evidências `/tmp/comparacel-performance-product-mobile.png`, `/tmp/comparacel-performance-comparison-mobile.png` locais.

Medições locais no servidor (cache aquecido, não equivalem ao tempo total do usuário): home 597 ms, produto 312 ms, comparação 160 ms; todos 200/HIT. Imagens de exemplo 384px WebP 16.956 e 13.488 bytes. Sem reinícios após ativação no intervalo observado; RSS Node em torno de 630–705 MB durante testes (MemoryCurrent inclui cache de arquivos e não equivale ao heap/RSS). Continuar observando carga real.

Índices conferidos via SHOW INDEX: products PRIMARY(source_hash), owner_uid, category_slug, is_active; firebase_documents PRIMARY(path_hash), collection_hash, root_collection, owner_uid, import_id; cache e cache_locks chave primária(key) e expiration. EXPLAIN da consulta pública usa products_is_active_index e join por PK, mas registra Using temporary/Using filesort devido à ordenação por BINARY JSON_UNQUOTE(JSON_QUOTE(document_id)). Não foi aplicado índice novo nem alterada a consulta Laravel nesta correção; otimização da ordenação/índice composto exige migração com collation/semântica de cursor verificadas. Não anunciar como já implementada.

## 24/10/2026 — upgrade e controle do cache em disco

O responsável redimensionou a máquina compartilhada de ComparaCel/Comprar Jogo para CPX32. Verificação por SSH: 4 CPUs e 7.745 MiB de RAM; o disco permanece com 40 GB nominais. Docker e Compose instalados pelos pacotes Ubuntu, OpenSearch 3.9.0 em `/opt/comparacel-opensearch/compose.yaml`, volume persistente, porta somente 127.0.0.1:9200, heap 1 GB e limite 2 GB. Instalação detalhada em `docs/opensearch.md`.

A limpeza anterior por idade permitia acumular 15 GB de páginas em menos de uma hora. `deploy/hetzner/page-cache-cleanup.py` passou a limitar o route-cache total a 2 GiB, TTL de 15 minutos e piso de 3 GiB livres; timer a cada 5 minutos. Protege arquivos dos últimos 60 segundos e remove somente caches regeneráveis. Aplicado em produção: 13.797 arquivos/13,39 GB liberados. Banco, imagens e código preservados. Teste isolado verificou TTL, orçamento, release inativo e preservação de arquivos recentes e código.

O catálogo inicial embutido pelo layout passou a uma amostra por categoria e destaques. O navegador completa o catálogo pela API e compartilha a mesma requisição/cache por 60 segundos; alterações administrativas invalidam essa cópia local. Prévia inicial: HTML da home 503.127 bytes, contra os megabytes anteriores. Fichas de produto e comparação continuam recebendo especificações completas explicitamente.

Release final ativo: `20261024-opensearch-v2`, preservando `20261024-performance` para reversão. Integração e sincronização do OpenSearch ativadas, detalhes em `docs/opensearch.md`. Cache das recomendações e redirecionamentos de fichas unidas usa a tag pública existente para manter ISR. Verificação final Chrome em produção passou: fichas completas, comparação longa, quatro respostas 200 concorrentes, zero erros JS; painel de união testado com gravações interceptadas. Ambos os sites responderam 200 em cerca de 108 ms na medição feita no próprio servidor. Host com aproximadamente 4,27 GiB disponíveis e 12 GiB de disco livres, sem reinícios do frontend durante a observação. Continuar monitorando sob carga real.

## Extensão 1.9.0

Release preparado `20261024-extension-190`, com ZIP público atualizado em `/extensions/comparacel-collector.zip`, atualização geral nas três lojas e conferência de identidade pelo servidor/OpenSearch. Ver `extensions/comparacel-collector/README.md` e `docs/opensearch.md`. Testes Node sem falhas (um teste opcional pulado), build/TypeScript e lint focado passaram; teste completo da extensão no navegador usa lojas simuladas e não grava ofertas reais. Necessário atualizar a extensão descompactada no Chrome, não apenas recarregar o site.

Extensão 1.9.1 validada: 245 testes Node (244 passaram, um opcional pulado); build/TypeScript e lint focado sem erros. Teste no navegador inclui falha temporária de afiliado: fila continuou, executou segunda passagem e respeitou duas ofertas também nas retentativas. Campos técnicos coletados são renovados nas atualizações automáticas comprovadas e nas atualizações em massa de anúncios vinculados; campos ausentes, SEO e outras lojas são preservados. Permissão `power`, relatório JSON e checkpoints limitados incluídos.

Ativação concluída: release ativo `/var/www/comparacel-frontend/releases/20261024-extension-191`; anterior `20261024-extension-190` preservado. ZIP público 1.9.1 conferido por SHA256 `06c318776c938bf105831e24ceb9ce4541c51855fcf4a8d1db19c1196cf14018`. Produtos reais e consultas OpenSearch passaram, ambos os sites 200, cron de busca success, frontend sem reinícios na observação. Não executada automação real nas contas das lojas; o operador deve atualizar a extensão no Chrome e iniciar a fila.

Extensão 1.9.2: corrigida a ambiguidade do botão de lote antigo que terminava em revisão. Tela principal e atalho do painel priorizam atualização automática; o preparo manual fica em details fechado por padrão, com botão distinto. Mensagens automáticas não pedem conferência. Teste do navegador confirmou tela automática padrão, publicação sem checkboxes, continuidade após falha e limites entre retentativas. Atualização somente dos arquivos ZIP públicos, sem reiniciar o frontend; pacote versionado `/extensions/comparacel-collector-1.9.2.zip`, SHA256 `f1a7e61cf5015dc2897b68c4139ad0152a3b954943ba8b2c52c02119814f3a8a`. Backend permanece no release 20261024-extension-191.

Extensão 1.9.3: painel lateral acompanha a automação usando snapshot leve do chrome.storage (contadores, produto, etapa, horário e aba da automação), sem polling da API. Inclui retorno à aba existente e solicitação de pausa. Teste de navegador confirmou recuperação do progresso ao abrir o painel, atualização via eventos, contadores, retorno sem duplicar aba e envio de pausa; lint sem erros, aviso preexistente popup.js. ZIP versionado `/extensions/comparacel-collector-1.9.3.zip`, SHA256 `4f5294d51f9c67c15451d6623ea722bbd05c8dfe04299e40391a267f73171b74`. Atualização de arquivos públicos e reinício do frontend para reconhecer o novo caminho estático; backend permanece no release extension-191.

Extensão 1.9.4 publicada: espera de 5 segundos e até 3 tentativas totais na leitura de produto/preço e geração de afiliado, com reload nas tentativas seguintes; revalida anúncio e relê preço após reload. Geração do afiliado ocorre antes da decisão final de identidade, mantendo bloqueio de publicação incerta. Painel mostra afiliados obtidos separadamente de ofertas salvas. Testes unitários confirmaram 3 leituras/2 reloads e teste de navegador recuperou falha transitória. Download público `/extensions/comparacel-collector-1.9.4.zip`, SHA256 `61b4f5b4a6edff3bfd6a89357023dac4d37d33158df45da935b19d3ebc7b3453` conferido. Backend permanece no release extension-191.

Extensão 1.9.5: removidas esperas incondicionais de 5 segundos na leitura do produto e na geração de afiliado. Primeira tentativa imediata; espera de 5 segundos somente após falha, antes de reload, até 3 tentativas totais. Evita segunda coleta completa antes de abrir o afiliado na primeira tentativa; revalida após reload. Nove testes de descoberta e teste completo de navegador passaram; lint focado sem erros. ZIP `/extensions/comparacel-collector-1.9.5.zip`, SHA256 `cde7b221f19ac20b821825e7d063f613462a5c19f92724f982da5d4d39179a9d`. Backend permanece extension-191.

Extensão/API 1.9.6: corrigidos bloqueios de gravação — ausência de texto explícito de origem não é tratada como erro, sem alegar envio nacional; usados e internacionais identificados continuam recusados. Identificação de oferta aceita marca+modelo completo e atributos necessários nas famílias suportadas, preservando variantes/sufixos e excluindo acessórios. Anúncios ativos já vinculados por ID exato podem ser renovados sem novo GTIN, sem ignorar conflitos; união de fichas não foi relaxada. Retoma pendências anteriores via policyVersion 2, preservando ofertas já salvas. Teste de navegador com condição nova e origem desconhecida salvou ofertas simuladas, e reprocessou checkpoint antigo. 247 testes Node (246 passaram, um opcional pulado); build/TS e lint focado passaram. Nenhuma oferta fictícia gravada em produção. Release ativo `20261024-extension-196`; ambos os sites 200 e cron success. ZIP `/extensions/comparacel-collector-1.9.6.zip`, SHA256 `70b5333dd33cf6e21cc78aa629be2e14fb77723c5a5b132598595d98294fdd5e`.

## 25/10/2026 — tema do blog alinhado ao site

- Release publicada: `20261025-blog-theme`; anterior `20261024-store-logos-lowest-price` preservada para reversão. Pacote SHA256 `9060f1c03fb2ef3c9ec72144921b405932803f6d58a2fdde03f809d367933764` conferido no servidor.
- Removidos estilos legados de cabeçalho/rodapé do CSS editorial. Blog usa os tokens de marca e superfície do site, contêiner compartilhado, cards e botões padronizados; artigos e critérios editoriais seguem o mesmo layout. Navegação editorial compartilhada adicionada.
- Build de produção com Webpack e TypeScript aprovado. Suíte Node: 49 arquivos passaram no sandbox; o arquivo de integrações falhou por EPERM e passou integralmente fora dele. Teste visual local passou para home, critérios editoriais, artigo publicado e larguras de 360, 390, 768 e 1024 pixels.
- Prévia isolada confirmou novo layout, home, critérios editoriais e catálogo 200; API administrativa sem sessão 401. Ativação atômica com restauração automática em caso de falha. Frontend ativo e limpeza de cache `Result=success`, cerca de 5 GB livres. Configuração privada, API Laravel e dados preservados.
- Verificação pública específica aprovada em `https://comparacel.com.br/blog`: home, critérios editoriais e artigo publicado, cabeçalho/rodapé únicos, tokens de marca/superfície corretos, cinco larguras entre 360 e 1440 px e zero erros JavaScript. Capturas em `test-results/blog-production`. O smoke geral `check-blog-production.mjs` passou pelas consultas HTTP e parou no seletor de ordenação “Menor preço” do catálogo; não declarar aprovação do fluxo geral. O teste específico do blog foi concluído separadamente.

## 25/10/2026 — produtos e afiliados no blog, correção das capas

- Release `20261025-blog-commerce` ativada no frontend, API Laravel e serviço administrativo. Anteriores preservadas: frontend `20261025-blog-theme`, API `20261024-management-inter`, integrações `20261024-admin-mvc-full`. Configurações privadas e sessões preservadas; não houve migração de banco nem publicação de artigo.
- Editor busca produtos no OpenSearch com conferência das fichas e ofertas ativas na base principal. Seleção visual de até oito produtos e busca automática ao gerar sem seleção. Seções recebem `productId` validado e preservado; IDs longos até 400 caracteres são aceitos, mantendo a proibição de caminhos. O endpoint usa `blog.manage`, sessão e validação de origem.
- Tabela de modelos no início do artigo e botões de afiliado nos blocos de produto, com preço cadastrado, loja, condição Pix e links originais `sponsored`. Texto gerado usa dados do catálogo, sem preços inventados, avaliações fictícias ou publicação automática. Referência de organização de links indicada pelo usuário: Prosa na Cozinha.
- Causa do erro de capa: `blog/covers/...` era recusado com 422 pela API de arquivos. Gerador agora usa `products/admin/blog-cover-<uuid>.webp`, compatível também com o download público. Cor da capa alinhada a violeta/lima.
- Build Webpack/TypeScript e lint focado aprovados. Suíte geral: 258 testes, 257 aprovados e um opcional pulado antes dos testes adicionais; testes adicionais do blog, IDs longos e upload passaram. Chrome com dados isolados validou buscar/adicionar/gerar/salvar/remover produtos, vínculos das seções, tabela, destinos afiliados, Pix e responsividade entre 320 e 1440 px.
- Prévia confirmou blog 200, origem externa 403 e busca sem sessão 401. Busca real encontrou oito TVs de 32 polegadas com ofertas ativas. Upload de WebP mínimo e download público 200 com comparação de bytes aprovados; arquivo temporário e registro de mídia removidos. Não foi chamada geração paga para validar.
- Ativação coordenada com rollback automático. Frontend e integrações ativos; novas rotas exigem sessão (401), API saudável, login administrativo 200, limpeza de cache `Result=success`, aproximadamente 4,5 GB livres.
- Pacotes finais SHA256: frontend `85c8065d0228089de1deab0bf241b09413f808181f7702b2321afbdac9f6d779`, integrações `38a8447e5b1302dec51c975490faf19b431057f24bdb0fb5dd2146047136c9e0`, patch Laravel `b792f3e9b9b4864e4eee17326330b32de330b91b7e2f1c72b09a87ce25c0b84d`. Dependências de runtime reaproveitadas das releases anteriores, com versões Next/React/Sharp/Firebase Admin conferidas; nenhum pacote novo foi acrescentado.

## 25/10/2026 — busca de produtos do blog no plural

- Release `20261025-blog-search-plural` publicada no frontend e serviço administrativo; anteriores `20261025-blog-commerce` preservadas. API Laravel permanece na release de commerce.
- Corrigido o falso resultado vazio para “Geladeiras”: normalização explícita de nomes de famílias no plural/singular, aplicada tanto à consulta do índice quanto à conferência das fichas. Requisitos do assunto, como “Frost Free”, são preservados quando a palavra-chave é ampla. Quantidades e termos editoriais como “10 Ótimas Opções” não entram como requisitos de produto. Dimensões continuam sendo conferidas no texto original, inclusive medidas com aspas.
- Com a pauta exata da captura do usuário (“Melhores Geladeiras Frost Free: 10 Ótimas Opções”) e palavra-chave “Geladeiras”, o serviço real retornou oito modelos Frost Free de Brastemp, Electrolux e Consul com ofertas ativas. Busca ampla por geladeiras e regressão de TVs 32 polegadas também retornaram oito modelos cada. Oito é o limite atual por artigo, não a contagem total do catálogo.
- Quinze testes específicos do blog, lint focado, TypeScript e build Webpack aprovados. Consultas reais repetidas antes da ativação; rotas protegidas retornaram 401 sem sessão. Frontend e serviço ativos; limpeza de cache concluída, aproximadamente 4,2 GB livres. Sem geração paga ou alteração de artigos.
- SHA256: frontend `16a3beae7dcfcb407669b3cd663afa9a8c205f010a1fa33210cfbac2bae4e1b5`, serviço `dadadaa27a16c75bfde8d20a4af8431508a0a78ffcc4d6f755185bdc12b4750b`.

## 25/10/2026 — apresentação do blog, fotos e biografia opcional

- Release `20261025-blog-presentation` publicada no frontend, integrações e API Laravel. Anteriores preservadas: frontend/integrações `20261025-blog-search-plural`, API `20261025-blog-commerce`. Configuração privada e artigos existentes preservados.
- Biografia do autor deixou de bloquear publicação/agendamento. Campo indicado como opcional; texto vazio não gera parágrafo ou descrição vazia no JSON-LD. Nome e revisão continuam validados.
- Arquivo do blog agora mostra o último post em destaque e todos os anteriores abaixo, seis por página, com navegação e filtro de categoria preservado. Removida a lógica que consumia os primeiros artigos apenas na coluna lateral. Canônicos de páginas numeradas e 404 fora do intervalo implementados.
- Capas horizontais preenchem o quadro; imagens verticais/quadradas de produto recebem composição editorial em violeta com foto preservada e título. Fotos de produto adicionadas à tabela, aos blocos individuais e à coluna relacionada. Blocos de oferta aparecem no início da seção de cada modelo.
- Testes específicos: 16 casos do blog, três de paginação e teste de upload, todos aprovados; lint focado, TypeScript e build Webpack aprovados. Chrome com dados isolados validou navegação entre três páginas, categorias, caso de apenas dois posts, carregamento rápido de capas, fotos e autoria sem bio; responsividade entre 320 e 1440 px.
- Conferência pública após deploy: três artigos disponíveis, destaque e lista de anteriores corretos, paginação visível, três fotos reais de geladeiras carregadas, capa vertical tratada, zero erros JavaScript e sem overflow móvel. Capturas em `test-results/blog-presentation-production`. Nenhum artigo foi alterado ou publicado automaticamente e nenhuma imagem paga foi gerada.
- Serviços ativos, rotas privadas 401 sem sessão e saúde da API 200. Aproximadamente 3,7 GB livres após ativação; limpeza de caches executada antes da preparação.
- SHA256: frontend `2f1d047807af952eb10ef2b54a2e6544ce9e078ea5cc1a5467bd36b5005abc12`, integrações `fee1b19bc8e94a60add1729b002ec5380d19050e25774e05b3da182c0b64cbb7`, template Laravel `92634faa09d07e8b6b386fee426549d7ef166c78840841e4df85f8affeb0a2b6`.

## Provedor de IA atual — 25/10/2026

Todas as integrações ativas utilizam OpenAI: blog e capas, SEO e otimização em lote, e correspondências Awin. Configuração privada: `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BLOG_MODEL`, `OPENAI_BLOG_IMAGE_MODEL`, `OPENAI_SEO_MODEL` e `OPENAI_AWIN_MODEL`. As entradas anteriores deste registro descrevem versões históricas; não há chamadas ativas para a API de geração do Google.

Publicado `20261025-openai-system` no frontend, serviço de integrações e painel Laravel. Ambiente de produção e `.env.local` migrados para OpenAI; variáveis antigas removidas. Auditoria confirmou acesso ao modelo e ausência de chamadas legadas nos módulos ativos. Validações: 272 testes aprovados, um teste opcional ignorado, build de produção aprovado; SEO e Awin validados com a API real sem publicar conteúdo ou gravar ofertas. A geração de capas foi ajustada para fotografia sem texto ou elementos gráficos sobrepostos e conferida visualmente em imagem real de teste.

## 28/10/2026 — GTIN no JSON-LD dos produtos

- Frontend publicado na release `20261028-product-gtin`; anterior `20261028-shopee-reuse` preservada para reversão. Nenhuma alteração de configuração privada, backend ou banco.
- GTIN extraído de especificações explicitamente identificadas como EAN/GTIN/UPC/código de barras. Comprimento e dígito verificador validados; códigos conflitantes omitidos. Famílias agrupadas não recebem GTIN único nem AggregateOffer de variantes distintas. Preços não finitos e destinos que não sejam HTTP(S) são excluídos do schema.
- Suíte geral: 64 arquivos passaram no sandbox; o arquivo de integrações passou fora dele (quatro casos). TypeScript, lint focado e build Webpack aprovados. Pacote standalone sem arquivos `.env*`; SHA256 `a02bda9ecc31cc84d3755842fa93e4e7d2a3a54083f0df0313f6601d4ff6b44d` conferido no servidor.
- Prévia privada de produto aprovada antes da ativação atômica. Domínio público confirmou Product/AggregateOffer com BRL e ofertas reais, robots.txt permitindo páginas públicas; API administrativa sem sessão retornou 401. Serviço ativo, zero reinícios automáticos, limpeza de cache com resultado success e 12 GB livres.
- Smoke geral chegou à navegação no catálogo e parou novamente no seletor antigo de ordenação `option: Menor preço`, em `scripts/check-blog-production.mjs:67`; não declarar esse teste geral aprovado. Rich Results Test do Google não executado.

## 28/10/2026 — loja Gigantec na Awin

Programa aprovado `115463` (Gigantec) conferido pela API da conta e vinculado a `stores/gigantec` via `adminAwinProgrammes/115463`. Feed `109157`, “Gigantec - Product Feed”, atualizado em 28/10/2026 12:04:51 UTC, com 7.063 registros, todos lidos pelo parser e com links validados para a afiliação configurada. A operação de vínculo foi auditada com ator `system-awin-setup`.

Domínios HTTPS de imagens `www.gigantec.com.br` e `gigantec.com.br` adicionados ao importador; outros propósitos de busca e hosts semelhantes não foram liberados. Imagem real do feed baixada e validada (JPEG, 78.674 bytes), sem salvar produto ou imagem no catálogo. Alguns registros fornecem URL de imagem incompleta no feed da origem; esses itens continuam exibindo o aviso de imagem previsto pelo importador.

Testes de importação, Awin e sincronização aprovados; TypeScript, lint e build Webpack aprovados. Programa e feed dinâmicos dispensam lista fixa de anunciantes no código. Nenhum produto foi importado em massa, nenhuma comissão foi estimada e nenhum conteúdo pago foi gerado.

Publicação concluída em `20261028-gigantec` no frontend e serviço privado, com prévia privada, saúde autenticada, proteção por sessão e invalidação do catálogo aprovadas; pacote frontend SHA256 `3dbcf8b0c2390e2f7b2c8d057ad21e11ec011107241f2dd3133f4edaa1977f55`. API Laravel permanece sem alterações.


## 28/10/2026 — importação autorizada do feed Gigantec

Após autorização para importar em massa, os 7.063 registros do feed `109157` foram processados pelo importador Awin auditado. Resultado: **5.038 produtos novos publicados** e **230 ofertas vinculadas a fichas existentes**, sem substituir ofertas de outras lojas. Excluídos do lote: 1.422 itens fora do recorte editorial, 370 identidades ambíguas/possíveis duplicatas e três itens sem disponibilidade/preço válido. As duas falhas iniciais tinham marca `----`; foram recuperadas usando KingFast e Lecoo, explicitamente presentes nos respectivos títulos, com verificação de duplicidade e registro da correção. Nenhuma geração paga de IA foi executada.

Verificação posterior leu as 5.038 fichas publicadas: todas ativas e com oferta disponível da Gigantec. As 230 fichas atualizadas preservam os IDs e URLs de todas as ofertas anteriores. Cinco novas fichas ficaram sem imagem por falha na origem, sem imagens inventadas. Backups anteriores às atualizações, feed, checkpoints, resultados e verificação em `/root/comparacel-gigantec-import/`, acesso privado; ator de auditoria `system-gigantec-import-20261028`. Serviço transitório `comparacel-gigantec-import` concluiu com `Result=success`; invalidação do catálogo retornou 200. Mapeamentos Awin criados pelo importador permitem atualização pelo sincronizador existente.

Logo obtida do cabeçalho do site institucional oficial (`https://institucional.gigantec.com.br/images/relume-194150-p-800.png`), preservando a imagem branca/verde sobre fundo azul em SVG local. Identificação da loja adicionada ao componente compartilhado e às dimensões de ofertas em desktop/celular.

Logo publicada na release frontend `20261028-gigantec-logo`, mantendo worker e API anteriores. Build Webpack/TypeScript e lint focado aprovados. Pacote standalone sem `.env*`, SHA256 `00b5c5783e48e9a27c6e168e582ab72ac8d97042eb00dba5eebd0fe68db33b3b`; prévia privada conferiu SVG idêntico e publicação confirmou serviços ativos, zero reinícios automáticos e sincronização da busca sem falhas. Chrome em produção confirmou logo carregada (96×44 no desktop, 72×30 no celular), página de produto 200, JSON-LD de produto com Gigantec, ausência de rolagem horizontal no celular e produto presente em `/sitemap.xml`. Estatísticas de visita simuladas com resposta válida, sem inflar métricas reais. Evidências locais `/tmp/gigantec-logo-desktop.png` e `/tmp/gigantec-logo-mobile.png`.


## 29/10/2026 — SEO de categorias, fichas e comparações

Frontend publicado em `20261029-seo-catalog`, anterior `20261028-gigantec-logo` preservado; worker e Laravel mantidos. SHA256 do pacote sem env `0adb759b15e280005a9eb30b9ad120a855dcdb25d2295a2b5fe5a74e3e7d478c`, BUILD_ID `14wdKIfCjx1s-xcgprP53`. Conteúdo público principal entregue visível sem JavaScript; categorias paginadas em rotas ISR; canonical, aliases e pares invertidos normalizados; qualidade das comparações/JSON-LD e tratamento de fichas sem ofertas revisados. Contradições de especificações são omitidas com aviso; divergência explícita entre geração no ID histórico e nome atual suspende a apresentação da ficha, sem apagar dados da origem. Catálogo completo deixa de ser transferido automaticamente nas fichas individuais.

Build/TypeScript, testes focados e integração fora do sandbox aprovados. Lint focado sem erros; lint global mantém erros anteriores fora do escopo. Prévia privada, proteção de sessão, invalidação e ativação aprovadas. Em produção, 15 verificações HTTP/HTML, Chrome móvel e categoria/produto/comparação sem JavaScript passaram; serviços ativos, zero reinícios automáticos, limpeza de cache success e 7,6 GB livres após publicar. Relatório e arquivos: `docs/seo-improvements-2026-10-29.md`; resultados/capturas em `reports/seo-2026-10-29/`. Rich Results Test do Google e associação histórica de ai88001 não foram executados; busca na base de 8.402 registros não encontrou correspondência para o termo.


## 30/10/2026 — Identidade Awin e complementos de SEO

API, frontend e worker publicados em `20261030-awin-identity`, nesta ordem de dependências, com prévia privada e verificações de saúde. Anteriores preservados: API `20261028-blog-categories`, frontend `20261029-seo-catalog`, worker `20261028-gigantec`. BUILD_ID `A7eCoIU8Vgh_kFqerHGhQ`. Pacotes sem arquivos de ambiente; sem migração, troca de credenciais, DNS ou Nginx.

O endpoint privado Laravel compara a identidade em leitura e é consultado nas sugestões e antes de gravar novas associações de feed. Modelo comercial separado de MPN; conflitos de variante e atributos críticos ausentes impedem correspondência exata. Nenhum vínculo existente ou produto foi modificado. Amostra KaBuM de 20 anúncios em leitura: 4 com candidato exato, 8 para revisão, 8 sem candidato, zero gravações.

Home com metadados comerciais; sitemap com paginação das categorias. Em produção, 15 verificações HTTP/HTML e Chrome com/sem JavaScript aprovados; sitemap com 8.884 URLs, incluindo 307 páginas adicionais de categoria, sem duplicatas ou aliases `/pagina/1`. Serviços ativos, zero reinícios automáticos e timers existentes ativos. Evidências em `reports/seo-2026-10-30/`; detalhes e retorno em `docs/awin-identity-2026-10-30.md`. Pacotes e estado privado de retorno no servidor em `/root/comparacel-awin-release-20261030/`.

## Publicação do painel, API Go e integrações

`deploy/hetzner/publish-go.sh api|integracoes|tudo` compila, testa e monta as imagens
sem publicar. Com `--publicar`, exige a árvore sem alterações pendentes, envia as imagens
e executa `activate-go.sh` no servidor, que:

- recusa a troca com menos de 3 GB livres, sem alterar nada;
- guarda `release.env.bak-<tag>` e muda só `GO_API_IMAGE` e/ou `GO_INTEGRATIONS_IMAGE`;
- confere `/readyz` e a saúde das integrações e, em falha, restaura as imagens anteriores.

Migrations não são executadas: aplicá-las antes, com backup do banco. Os testes usam o
PostgreSQL e o Redis locais (`backend-go/README.md`) e o banco `comparacel_go_test`.
A chave SSH precisa estar no agente (`ssh-add ~/.ssh/hetzner_comparacel`).

Até 24/12/2026 a imagem das integrações em produção era uma base anterior ao Astro,
corrigida arquivo a arquivo, e não correspondia à `main`. A primeira publicação por este
script leva todas as diferenças acumuladas de uma vez.
