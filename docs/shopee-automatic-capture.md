# Shopee e aproveitamento automático — 1.13.0

Na automação por marketplace, Shopee deixa de ser limitada a preços existentes e permite buscar ofertas no portal de afiliados. A sessão normal do Chrome precisa estar autenticada. A extensão usa o cliente do próprio portal para as consultas GET `/offer/product/list` e `/offer/product`, preservando os mecanismos de sessão/verificação. Não lê cookies nem credenciais. Os endpoints, parâmetros, conversão de preço da lista (base 100000), campos e classes foram conferidos nos módulos públicos atuais da Shopee; os testes usam respostas controladas, sem a conta autenticada real.

O detalhe fornece o `long_link`; a extensão confere que é um endereço de afiliado do mesmo anúncio. Não fabrica tags, não aceita um link comum como afiliado e não tenta contornar login ou CAPTCHA. Lê o preço exibido do produto, recusa intervalos, e confere nome/URL do DOM contra os dados recebidos. Condição desconhecida, usados e origem internacional identificada não geram publicação automática. Mudança da interface e login ausente pausam a execução.

## Coletas aproveitadas

As execuções automáticas priorizam os anúncios compatíveis e completam até cinco tentativas com outros resultados relevantes. Quando a coleta válida não corresponde à ficha original:

1. Obtém e reconfere o afiliado da própria loja.
2. Identifica a categoria pelo produto vendido, sem herdar automaticamente a categoria procurada.
3. Reutiliza a vinculação exata da origem ou uma família única e comprovada. Caso contrário, o mecanismo de correspondência normal decide entre produto existente e novo.
4. Novos produtos com imagem importada, preço, origem válida e afiliado são publicados imediatamente; importações manuais mantêm o comportamento de rascunho.
5. O relatório distingue produto criado, produto de destino e ficha original. Aproveitar a coleta em outra ficha não completa falsamente a busca original.

Correspondências incertas, falta de imagem e dados incompletos não viram associações inventadas; são registradas e a execução continua sem pedir aprovação manual. As demais ofertas e dados editoriais de produtos existentes são preservados. A deduplicação, o controle de revisão, a vinculação da origem e os limites de importação existentes continuam aplicados.

## Validação

- Build de produção e TypeScript aprovados; lint dos módulos alterados sem erros.
- Suíte geral: 328 testes, 327 aprovados e um opcional ignorado.
- Testes adicionais: cliente do portal e reinjeção de scripts; identidade divergente, link comum, preço em faixa, condição desconhecida/usada e login; publicação automática versus rascunho manual; idempotência e concorrência; reaproveitamento em outra ficha sem contaminar as ofertas do alvo.
- Validação autenticada real da Shopee permanece pendente por depender da sessão do usuário no Chrome. Nenhum produto fictício foi publicado para testar.

## Publicação

Frontend e serviço privado ativados na release `20261028-shopee-reuse`, mantendo as releases anteriores para rollback. Prévia validou home, categoria, blog, stories e produto (HTTP 200), importação sem token bloqueada (401), serviço privado (200) e bytes do ZIP. Download público 1.13.0 conferido contra o arquivo local; cinco candidatos preservados.

## 28/10/2026 — painel manual separado da fila (1.13.2)

O painel abre na aba Coleta manual; o monitor da fila aparece apenas na aba Automação. Notificações não mudam o modo nem sobrescrevem a captura e o afiliado. Com a fila em execução, não há coleta automática ao abrir o painel. Cada nova coleta recalcula a chave do rascunho pela aba/endereço. A obtenção manual do link usa a aba capturada e confere seu endereço, sem depender do foco que a automação alterar.

Teste de navegador com fila simulada confirmou isolamento dos modos, formulário preservado durante eventos da fila, afiliado vinculado ao anúncio original e rascunhos separados. Testes dos geradores de afiliado Amazon e Mercado Livre passaram. A automação autenticada real no navegador do usuário não foi interrompida nem controlada.

ZIP 1.13.2 publicado no download atual `/extensions/comparacel-collector.zip?v=1.13.2`; o arquivo versionado foi copiado ao servidor, mas a URL nova retorna 404 até o Next atualizar seu inventário de arquivos públicos. Não reiniciar o site durante a fila do usuário apenas por esse endereço alternativo; SHA256 `cfb224b4f48b03543ef0d81b47766ce74d59b3d4a26b1af09d638ea08d0bf72a`. ZIP anterior preservado no servidor. Sem reiniciar serviços ou alterar filas no banco. O usuário precisa pausar e aguardar o anúncio atual antes de atualizar/recarregar a extensão instalada; depois pode retomar o checkpoint salvo.

## 28/10/2026 — recusa de sugestão e categoria livre (1.13.3)

Sugestões por nome deixam de ser selecionadas automaticamente. Quando uma sugestão for selecionada, **Não é este produto — importar como novo** limpa a seleção, libera a categoria e preserva captura/afiliado. A categoria anterior da coleta manual é restaurada quando disponível. Rascunhos anteriores continuam permitindo recusar a sugestão salva. Correspondência exata por anúncio permanece protegida contra duplicação; nenhuma ficha existente é modificada ao recusar uma sugestão.

O teste de navegador simulou Xbox com sugestão de headset Razer: seleção automática vazia, categoria livre, seleção explícita do headset bloqueando a categoria da ficha existente, recusa retornando à importação nova e à categoria Consoles e controles. Os testes de isolamento dos modos, obtenção do afiliado na aba capturada e rascunhos separados continuaram aprovados. Nenhum produto real foi salvo.

ZIP atual publicado em `/extensions/comparacel-collector.zip?v=1.13.3`; SHA256 `b7b8d0cc981b1036f2b9834c4dfea7b730bcdd9642bd781dc5dcdf1b7962956a`. Versão anterior preservada no servidor. Sem reiniciar serviços ou alterar vínculos, categorias e filas do catálogo.

## 28/10/2026 — publicação imediata de produtos novos

A rota `/api/extension/import` solicita `publishNew` para importações novas (`mode: import`), incluindo coleta manual. O persistidor já aplica `isActive=true` apenas quando não existe uma ficha anterior. Adicionar oferta ou atualizar uma ficha existente continua preservando seu estado de publicação. As validações de preço, categoria, afiliado e identidade continuam ativas.

A resposta informa que o novo produto foi publicado e está disponível na vitrine. Após salvar, a rota invalida o catálogo e a página do produto como já fazia. Extensões anteriores também recebem o novo comportamento do servidor. A versão 1.13.4 do ZIP apenas atualiza os textos e a versão do painel.

Testes da rota comprovam criação com oferta válida e `isActive=true`, resposta de publicação e preservação de uma ficha existente desativada. Testes de importação existentes, TypeScript e lint aprovados. Nenhum produto fictício foi criado no catálogo real e nenhum produto antigo pendente foi publicado em massa.

Frontend publicado em `20261028-extension-public`, anterior `20261028-blog-citations` preservada. Pacote SHA256 `fdb612e1045885b0930d5d889d305727e106e3b9f0c6657350c7ca22a6b9cca3` conferido. Prévia privada e saúde de frontend/integrações aprovadas. API Laravel, serviço privado, banco e produtos existentes preservados. ZIP 1.13.4 incluído no download atual, com texto de publicação atualizado.

## API oficial de afiliados — preços (24/12/2026)

`lib/shopee-affiliate.ts` consulta `productOfferV2` com `SHOPEE_AFFILIATE_APP_ID` e `SHOPEE_AFFILIATE_SECRET`
(somente no servidor). `lib/shopee-price-sync.ts` atualiza as ofertas `SHP<loja>-<item>` de produtos publicados
e `services/admin-integrations/shopee-price-sync.cjs [--dry-run] [--limit=N]` é o comando agendado. O botão de
atualizar preço do painel usa a mesma consulta.

- A API não informa o desconto no Pix. Um preço guardado que seja exatamente o da API com 8%, 5% ou os dois
  descontos é mantido como Pix; nos demais casos vale o preço normal da API.
- Anúncio com preços diferentes por opção: vale o menor, gravado com `priceFrom` e exibido como "a partir de".
  Preço guardado igual ao da opção mais cara é mantido. Editar o preço no painel remove a marca.
- Anúncio que reúne capacidades (128/256 GB): o menor preço pode ser de outra versão, então nunca substitui o guardado.
- Anúncio ausente ou salto acima do dobro/abaixo da metade: último preço mantido.
- Anúncio fora da API há 7 dias (desde a última confirmação): a oferta é ocultada com `unavailableBy: shopee-sync` e volta
  sozinha se reaparecer. Se mais de 5 ofertas e 20% delas sumirem na mesma rodada, nada é ocultado.
- Oferta desativada por uma pessoa não é religada; reativar uma ocultada dá mais 7 dias. Nenhum anúncio é trocado.
