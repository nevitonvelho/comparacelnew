# Extensão Comparacel

Chrome e Edge, Manifest V3. Importa o produto visível no Mercado Livre, Amazon Brasil ou Shopee.

## Instalação

1. Abra `chrome://extensions` (ou `edge://extensions`).
2. Ative o modo de desenvolvedor e clique em **Carregar sem compactação**.
3. Selecione esta pasta, que contém `manifest.json`.
4. No Comparacel, abra **Extensão → Gerar chave de conexão**.
5. Na extensão, abra **Conexão com o Comparacel**, informe o endereço do site e cole a chave.
6. Clique em **Conectar e carregar categorias**.

Pode usar `http://localhost:3000` durante o desenvolvimento ou o endereço HTTPS do site publicado. Para outros domínios, a extensão pede acesso somente ao endereço configurado.

## Uso

1. Abra a página de produto no Mercado Livre, Amazon ou Shopee. Vitrines, páginas de busca e páginas de verificação não são produtos.
2. Clique no ícone da extensão. A página atual é coletada ao abrir o painel lateral; **Coletar página aberta** permite repetir a coleta.
3. A extensão verifica se o anúncio já existe, pelo identificador do anúncio na Amazon, Mercado Livre ou Shopee. Se existir, mostra a ficha e os botões de atualização.
4. Para um produto novo, cole seu link de afiliado, escolha uma categoria e clique em **Importar produto novo**. Mantenha o painel lateral aberto até aparecer o resultado.
5. Clique em **Abrir produto no painel** para revisar. Produtos novos ficam como rascunhos; produtos existentes mantêm publicação e campos manuais.

A extensão envia título, descrição, marca, preço, condição de pagamento quando identificada, URL da imagem principal e características visíveis. Não envia cookies, senha, HTML completo ou credenciais do Firebase. A imagem é baixada pelo servidor e enviada ao Storage; se esse download falhar, o produto é importado com aviso para enviar a imagem na edição. O preço coletado é enviado mesmo se o servidor não conseguir acessar a página do produto.

## Conexão

A chave é salva somente no armazenamento local da extensão. O servidor guarda seu hash, com validade de 30 dias, e verifica as permissões atuais da conta a cada operação. Gerar uma nova chave invalida a anterior; **Revogar conexão** a desativa imediatamente. A chave só permite carregar categorias, consultar produtos e importar/atualizar pela rota da extensão, não autentica as outras rotas do painel.

O painel não precisa ficar aberto depois da conexão. O servidor Comparacel precisa estar acessível. Na coleta individual, a extensão utiliza a página que você abriu. No lote, abre uma aba por anúncio após você iniciar. Não resolve verificações das lojas. Se os seletores de preço mudarem, a coleta informa erro em vez de enviar zero.

Uma coleta vale por 24 horas e passa por validação no servidor. Não há publicação automática nem execução periódica. A atualização em lote depende da tela da extensão aberta e do início manual.

## Ficha técnica e destaques

No Mercado Livre, a coleta tenta carregar a seção de características, lê tabelas tradicionais e novas tabelas `striped-specs`, pares de campos e propriedades estruturadas JSON-LD. O painel lateral informa quantas características encontrou. Se nenhuma aparecer, abra/expanda as características do anúncio e colete novamente. Reimportar o mesmo produto acrescenta características ausentes e preserva valores editados no painel.

Quando os destaques estão vazios, o servidor pode gerar alguns pontos técnicos a partir de características explícitas, como NFC/5G informados ou ausência declarada de carregador. Não cria uma desvantagem quando a informação está ausente, nem substitui a análise editorial já cadastrada. Confira os destaques no painel antes de publicar.

## Atualizar e adicionar a outra loja

- **Atualizar apenas o preço** usa o preço e a condição de pagamento coletados. Mantém o link de afiliado, a ficha, a disponibilidade cadastrada e as outras ofertas. Não precisa colar o afiliado novamente.
- **Atualizar todas as informações** atualiza nome, marca, descrição, imagem e características encontradas, além da oferta da loja aberta. Características ausentes na coleta, publicação, notas, SEO, análise editorial e ofertas das outras lojas são mantidas. Se a imagem falhar, mantém a anterior e mostra um aviso.
- **Adicionar / atualizar oferta e link de afiliado** salva somente a oferta da loja aberta, sem alterar a ficha técnica. Em anúncios já vinculados, deixar o afiliado vazio mantém o link cadastrado.

Se o produto já foi importado da Amazon e agora você está na página dele no Mercado Livre (ou o inverso), use **Buscar produto** pelo modelo, parte do nome, URL pública `/produto/...` ou link de edição do painel. Selecione a mesma ficha, confira a versão/capacidade, cole o afiliado da loja aberta e clique em **Adicionar / atualizar oferta e link de afiliado**. A oferta original permanece e o produto passa a ter as duas opções de compra. Nas próximas visitas ao mesmo anúncio, a extensão reconhece essa ficha automaticamente.

A seleção entre lojas é explícita: títulos diferentes ou produtos com nomes parecidos não são unidos automaticamente. Cada ficha aceita uma oferta por loja; salvar outro anúncio da mesma loja substitui aquela oferta.

Após atualizar a extensão, clique em **Recarregar** em `chrome://extensions`. Se instalou pelo ZIP do painel, baixe a nova versão e carregue a pasta descompactada.

## Identificação automática (1.1.1)

Ao abrir a extensão, ela verifica o identificador do anúncio. Se ainda não estiver vinculado, busca automaticamente fichas com nome/modelo semelhante e mostra as sugestões, com a primeira selecionada. Você não precisa digitar o nome a cada visita. Confira o produto sugerido e clique na ação desejada; o vínculo só é salvo ao adicionar/atualizar a oferta. Diferenças explícitas de modelo, capacidade ou tensão excluem a sugestão. A busca manual fica recolhida em **Não encontrou? Buscar outro produto**, já preenchida com o título coletado.

### Precisão e compatibilidade (1.1.2)

O código de modelo (como ME23B) tem prioridade sobre textos extras do anúncio. A tensão ausente no título de uma loja não impede a sugestão; tensões ou capacidades explicitamente diferentes continuam sendo excluídas na API atual. Se o site conectado ainda não retorna sugestões automáticas, a extensão faz a busca pelo modelo na API anterior, sem exigir digitação. Os resultados dessa compatibilidade também são apresentados como possíveis correspondências para conferir antes de salvar.

### Busca manual (1.1.3)

A busca aceita títulos copiados com aspas, diferenças de ordem/pontuação e nomes abreviados de modelos. Para TVs Samsung, reconhece códigos completos como UN55U8100FGXZD e a família U8100F, preservando a distinção de tamanho. Mostra a quantidade de resultados junto ao campo e seleciona a primeira ficha encontrada, para você conferir antes de salvar a oferta. Em sites com a busca anterior, tenta novamente pelo modelo quando o título completo não retorna resultados.

### Rascunho preservado (1.1.4)

Ao fechar e reabrir o painel lateral no mesmo anúncio, a extensão restaura a coleta, o título digitado na busca, o link de afiliado, a categoria e o produto selecionado. Pode sair para copiar informações e voltar sem preencher tudo novamente. O rascunho fica separado por aba e anúncio, com validade de sete dias. O botão **Coletar página aberta** inicia uma nova coleta.

### Oferta indisponível (1.1.5)

Nos anúncios já vinculados, use **Marcar oferta como indisponível**. Funciona também quando a página não apresenta preço. Mantém o link de afiliado e o último preço, altera apenas a disponibilidade daquela loja e preserva as demais ofertas. No painel, o link fica esmaecido e identificado como **Indisponível**. Quando a oferta voltar, colete novamente e use **Atualizar apenas o preço** para reativá-la.

### Diagnóstico de API anterior (1.1.6)

Se o servidor conectado ainda recusar a ação de indisponibilidade, a mensagem identifica o endereço que precisa receber a atualização. Atualizar apenas a extensão não atualiza a API do site publicado. Os campos permanecem preenchidos após o erro.

### Atualizar preço de produto selecionado (1.1.8)

O botão **Atualizar apenas o preço** também aparece para fichas sugeridas ou selecionadas na busca manual. Se a ficha ainda não possui oferta desta loja, informe o afiliado: a ação adiciona/atualiza sua oferta, sem substituir nome, imagem, descrição ou ficha técnica. Confira se a sugestão corresponde ao mesmo modelo e versão. Se já existe oferta desta loja, a atualização de preço mantém seu afiliado salvo, mesmo quando o identificador do anúncio aberto mudou. Não é necessário preencher o link novamente.

### Oferta indisponível em ficha selecionada (1.1.9)

O botão de indisponibilidade também aparece para fichas sugeridas ou selecionadas na busca quando já possuem uma oferta da loja aberta. Confira modelo e versão antes de marcar. A ação preserva o link, o último preço e as ofertas das outras lojas; não exige preço na página.

### Conferência por variante (1.1.10)

As sugestões diferenciam cores quando ambas as fichas informam a cor. A mensagem de sucesso identifica o nome completo da ficha atualizada. Conferir uma variante não marca outra variante como conferida.


## Atualizar preços em lote (1.2.0)

1. Conecte a extensão e clique em **Atualizar preços em lote**. Uma tela própria fica aberta mesmo depois de fechar o painel lateral.
2. Clique em **Carregar todas as ofertas**. Não há filtro por data nem limite de quantidade na fila; inclui ofertas conferidas hoje e sem data; links sem identificador de anúncio ficam para conferência manual. Inclui rascunhos e ofertas indisponíveis para permitir reativação quando houver preço válido.
3. Clique em **Iniciar atualização** e permita o acesso à Amazon, ao Mercado Livre e à Shopee quando o navegador pedir. O lote abre uma aba de coleta por vez, salva apenas o preço/condição, preserva o afiliado e avança com intervalo entre anúncios.
4. Use **Pausar** e **Continuar atualização** quando necessário. Se aparecer uma verificação da loja, o lote pausa e abre a aba correspondente; resolva nela antes de continuar. Pode também deixar esse anúncio para revisão e continuar a fila.
5. Confira o progresso e as pendências. Anúncios identificados sem preço são marcados como indisponíveis após três leituras rápidas. Se um anúncio do Mercado Livre redirecionar para a página geral do produto sem preço, a extensão confirma a oferta original da fila e a semelhança do título antes de ocultá-la. O último preço e o afiliado são preservados. Erros de navegação, verificações de acesso e anúncios diferentes não alteram a disponibilidade. Uma coleta válida reativa a oferta; após 60 dias sem preço, o site remove o link da oferta e mantém o histórico.

O servidor confirma o produto, a loja, o identificador do anúncio e o link cadastrado antes de salvar. Um redirecionamento para outro anúncio ou uma oferta alterada após carregar a fila exige revisão. Atualizações de preço e marcações de indisponibilidade pela extensão não têm limite por hora e não consomem a cota de importações. O intervalo mínimo de quatro segundos entre operações e a proteção contra operações simultâneas continuam ativos. Fechar a tela ou o navegador interrompe a execução; reabrir recupera o último progresso salvo, sem iniciar sozinho. Apenas um lote executa por vez. A chave de conexão precisa continuar válida e o servidor e a extensão precisam estar atualizados.

### Lote mais rápido (1.2.1)

A página tem até 20 segundos para carregar. Depois de carregada, o lote tenta ler o preço três vezes, com intervalo de 1,5 segundo. Se houver título do produto e faltar preço, marca somente aquela oferta como indisponível. As gravações respeitam o intervalo mínimo do servidor (4,1 segundos), sem esperar cinco segundos adicionais entre anúncios.

### Todas as ofertas (1.2.2)

A fila inclui todas as ofertas identificadas da Amazon, Mercado Livre e Shopee, independentemente da última conferência. Não limita a quantidade de produtos; mantém o limite de gravações por hora da API. Para repetir um lote concluído ou expandir um lote antigo, clique em **Carregar todas as ofertas**.

## Marcações na busca (1.3.0)

Com a extensão conectada, as buscas da Amazon Brasil e do Mercado Livre mostram uma marcação em cada anúncio identificado: **anúncio já cadastrado**, **possível produto cadastrado** ou **nenhum correspondente encontrado**. A marcação lista as lojas da ficha e indica quando é possível adicionar a loja atual. Sugestões por nome não confirmam identidade: confira modelo, capacidade e versão. Nenhum correspondente encontrado não garante que o produto esteja ausente da base.

Clique em **Abrir anúncio e usar extensão**, abra o painel lateral, confira a ficha sugerida, cole o afiliado da loja atual e use **Adicionar / atualizar oferta e link de afiliado**. As marcações apenas consultam a base; salvar continua sendo uma ação explícita no painel lateral. Falhas de conexão aparecem como consulta indisponível.

Após instalar esta versão, recarregue a extensão e as abas de busca. É necessário atualizar também o servidor Comparacel para aceitar a consulta de anúncios em lote. O acesso aos domínios das lojas permite mostrar as marcações automaticamente; a chave de conexão permanece no armazenamento da extensão e não é enviada ao código da página.

### Correção 1.3.1

Anúncios patrocinados com links de rastreamento também são consultados pelo título, como possíveis correspondentes. O indicador no canto inferior mostra o resultado da consulta e permite verificar novamente. Abrir o painel lateral em uma busca ativa as marcações também na aba atual.

### Visualização 1.3.2

Os resultados exibem uma etiqueta compacta sobre a imagem, sem aumentar a altura do card. Clique na etiqueta para abrir os detalhes e links; clique fora ou pressione Esc para fechar. O status de sucesso no canto da página também foi reduzido.

### Coleta 1.3.3

Páginas de produto /up/MLBU… passam pela coleta normal, em vez de serem confundidas com buscas. Os links abertos pelas etiquetas preservam os parâmetros e fragmentos originais para manter a identificação do anúncio.

### Ofertas 1.4.0

Selecione a ficha sugerida por semelhança ou busque por nome/modelo. Confira capacidade, cor e voltagem antes de vincular. Cole o link de afiliado e use **Adicionar / atualizar este anúncio e afiliado**. Repita para quantos anúncios precisar, inclusive vários da Amazon ou Mercado Livre (até 50 ofertas por produto). A lista mostra os preços em ordem crescente. Atualizar apenas o preço e marcar indisponível atuam somente no anúncio identificado; outros links são preservados.

O histórico público reúne as lojas em uma curva de mínimos diários observados. As médias de 30/90/180 dias exigem ao menos sete dias observados com intervalo de 14 dias; dias sem consulta não são estimados. Atualizações confirmadas são registradas mesmo quando o preço permanece igual.

### Shopee 1.5.0

Abra a página do produto em **shopee.com.br**, aguarde o preço carregar e selecione uma variação, quando houver. Clique em **Coletar página aberta**. Cole seu link de afiliado da Shopee (por exemplo, `https://s.shopee.com.br/...`), escolha a categoria e importe um rascunho, ou selecione uma ficha existente para adicionar outra oferta. O link de afiliado permanece no botão de compra; os IDs da loja e do anúncio identificam a oferta para futuras atualizações.

URLs `/product/ID-DA-LOJA/ID-DO-PRODUTO` e `-i.ID-DA-LOJA.ID-DO-PRODUTO` são aceitas. A coleta inclui preço, indicação de Pix quando confirmada, nome, marca, descrição, características e imagem disponíveis na página. Parcelas e preços riscados são ignorados; faixas de preço pedem uma variação com preço único. Páginas de login ou verificação devem ser concluídas no navegador antes da coleta. O suporte Shopee funciona pela página aberta na extensão, inclusive para conferir preços em lote; o importador automático de links do servidor continua para Amazon, Mercado Livre e Magazine Luiza.

Para atualizar uma instalação existente, substitua os arquivos na pasta da extensão pelos do novo pacote e clique em **Recarregar** em `chrome://extensions`.

### Ofertas 1.5.2

Anúncios de vendedores diferentes no mesmo catálogo do Mercado Livre são identificados pelo `pdp_filters=item_id:MLB…` ou `wid=MLB…` da URL completa. Cada anúncio mantém seu próprio link de afiliado. A extensão mostra **Adicionar outra oferta a este produto** para anúncios novos e **Atualizar este anúncio e afiliado** para anúncios já vinculados.

### Indisponibilidade automática 1.5.3

Ao coletar uma página sem preço, a extensão marca automaticamente a oferta como indisponível quando o anúncio já está vinculado exatamente ao cadastro. Sugestões pelo nome não desativam ofertas. A atualização em lote também faz essa marcação automaticamente. Falhas de acesso ou verificação permanecem como erros para revisão.

### Link de afiliado do Mercado Livre 1.5.4

Após coletar o produto, clique em **Obter link de afiliado do Mercado Livre**. A extensão abre **Compartilhar** na página e preenche o link `meli.la` gerado pela sua sessão. Confira a etiqueta selecionada no painel. Para gravar a alteração na oferta, selecione a ficha correta e clique em **Adicionar / atualizar este anúncio e afiliado**. Em produtos novos, use **Importar produto novo**. O link preenchido fica no rascunho local; obter o link não envia alterações ao site. Se a barra de afiliados não aparecer, entre no programa de afiliados ou cole o link manualmente.

### Abas ocupadas no Chrome 1.5.5

O lote tenta novamente operações de abas bloqueadas temporariamente pelo Chrome. Se o bloqueio persistir, pausa sem pular a oferta atual. Se a atualização já foi salva, conclui o fechamento da aba antes de abrir a próxima oferta ao continuar. Ao reabrir o lote, erros antigos “Tabs cannot be edited right now” voltam à fila, preservando os demais resultados. Recarregue a extensão sem desinstalar para manter os dados locais.

### Renovação dos links no lote (1.5.6)

Ao conferir uma oferta com preço, o lote gera novamente o link da Amazon pelo SiteStripe e do Mercado Livre pelo painel Compartilhar. Entre nas contas de afiliado corretas e selecione o ID de rastreamento desejado no SiteStripe antes de iniciar. A extensão usa a seleção do portal, sem fixar um ID no código.

Se não conseguir gerar o link, a oferta fica para revisão e não é gravada como atualizada. Ofertas sem preço mantêm o link anterior e são marcadas como indisponíveis. Shopee mantém o comportamento anterior. Instale o ZIP atualizado e publique também a API do site para salvar os links renovados.

## Buscar ofertas e painel lateral (1.6.0)

O ícone abre um painel lateral persistente (Chrome 116 ou posterior). Use **Buscar ofertas** para abrir a tela de descoberta, carregar os produtos cadastrados e escolher a ficha de destino. A busca abre Mercado Livre, Amazon e Magazine Luiza, remove anúncios conhecidos, filtra possíveis variantes incompatíveis e permite selecionar até três candidatos por loja. Os resultados são ordenados pelas vendas exibidas e depois pelo preço; não representam toda a oferta das lojas.

Clique em **Conferir e obter afiliados** para ler cada produto e gerar seu link pela conta conectada. Confira modelo, capacidade, cor e voltagem e marque a confirmação em cada cartão. Quando a loja não informar condição ou origem de envio, confirme manualmente após abrir o anúncio. Usados e envios identificados como internacionais são recusados. Clique em **Importar ofertas conferidas** para adicionar os anúncios à ficha escolhida, preservando as outras ofertas.

A busca guarda o progresso localmente e compartilha a trava do lote de preços para evitar duas operações simultâneas. Em caso de login ou verificação, resolva na aba da loja e retome a mesma ação. O coletor manual também oferece **Obter afiliado da Amazon** pelo SiteStripe.

Atualize a API do site e recarregue a extensão em `chrome://extensions`. A descoberta usa a conexão já configurada; não exige outra chave. Os testes de navegador usam lojas e API simuladas, sem gravar no catálogo real.

### Shopee no lote (1.6.1)

A Shopee abre em aba ativa e tem até 45 segundos para carregar o preço. Se houver faixa de preços, o lote pausa na oferta atual: selecione a variação correspondente ao produto cadastrado na aba aberta e clique em Continuar. Login, verificação e tempo esgotado também mantêm a aba e a oferta pendentes. Use Deixar anúncio atual para revisão para seguir sem essa oferta. A extensão não escolhe automaticamente uma variação nem transforma falha de leitura em falta de estoque.

### Leitura de preços Shopee (1.6.2)

Reconhece o campo `data-sqe="price"`, preços inteiros, decimais com ponto e metadados de preço com moeda BRL. Campos visíveis de preço não exigem fonte grande. Preços antigos riscados são removidos antes da leitura. Faixas de valores continuam exigindo selecionar a variação; parcelas e moedas estrangeiras não são utilizadas.

Na tela do lote, **Repetir falhas da Shopee** devolve apenas os itens dessa loja que falharam à fila, preservando os resultados concluídos das outras ofertas. Depois, clique em Continuar atualização. Recarregue a extensão e a aba do lote para carregar o leitor novo.

### Links de afiliado (1.7.0)

O leitor do Mercado Livre reconhece links em campos, texto, âncoras e atributos de cópia do painel, além de observar o botão Copiar sem ler o conteúdo anterior da área de transferência. A geração é executada no contexto da página para capturar a ação do portal. O lote pausa e mantém a aba aberta se não conseguir gerar o afiliado, preservando a oferta atual. Use **Repetir falhas de afiliado** para devolver erros antigos de geração à fila sem refazer os sucessos.


Na versão 1.7.0, a busca consulta Mercado Livre, Amazon e a vitrine magazinecomparacel do Magazine Você. São exibidos e selecionados até três anúncios compatíveis por loja, até nove no total. Os links do Magazine Luiza são preservados completos, incluindo os parâmetros do vendedor. A coleta manual reconhece Magazine Você e Magazine Luiza; ao coletar sua vitrine, o afiliado já é preenchido. Para importar, use o mesmo produto em um link da vitrine magazinecomparacel. O lote de preços também inclui Magazine Luiza e mantém seu afiliado cadastrado. Produto novo, versão e origem do envio precisam ser conferidos antes da importação, como nas demais lojas.

### Correção da busca Magazine Luiza (1.7.1)
A busca usa marca e modelo sem pontuação ou barras de sufixos regionais. Em erro 500, tenta novamente uma vez com termos mais simples. Se a loja continuar falhando, informa o erro sem importar ou alterar ofertas.

### Resultados da busca (1.7.2)
Anúncios com o mesmo código de modelo não são descartados por omitir textos promocionais no título. Modelo diferente, capacidade, voltagem, variante e condição continuam conferidos. A listagem informa por loja quantos anúncios foram lidos, já cadastrados, incompatíveis ou internacionais. Não duplica anúncios existentes e mantém até três novos candidatos por loja.

## Busca de ofertas em lote (1.8.0)

Em **Buscar ofertas**, carregue o catálogo e use **Buscar outras lojas em lote**. O filtro de nome/categoria acima também restringe a fila. Escolha 5, 10 ou 30 produtos; entram somente fichas cujos links cadastrados são todos da KaBuM.

A fila busca nas três lojas, lê os anúncios e tenta obter afiliados pelas contas conectadas no Chrome. Mantenha a tela aberta. Login, SiteStripe indisponível ou verificação da loja pausam a operação. Resolva na loja e clique em **Iniciar ou continuar busca em lote**. Resultados e posição são salvos localmente; não há execução em segundo plano com a tela fechada.

Depois, escolha as fichas marcadas **Revisar** no seletor. Confirme modelo/variante e, quando necessário, condição e envio; use **Importar ofertas conferidas**. Alternar fichas preserva os resultados. A busca em lote não publica automaticamente, não contrata IA e não cria parâmetros de afiliado. A correspondência ainda usa as regras existentes; candidatos podem precisar de nova busca. O teste automatizado usa lojas simuladas e não comprova disponibilidade dos portais nas contas do usuário.

### Correção 1.8.1 — somente catálogo publicado

A busca cruza as fichas administrativas com `/api/catalog` antes de carregar e executar buscas, preparação e importação. Rascunhos (incluindo adaptadores retirados da vitrine) não entram no seletor nem em novas filas; seleções antigas são bloqueadas antes de abrir lojas. Se o catálogo público falhar, a operação para sem usar dados antigos. Recarregue a extensão e clique em Carregar meus produtos para limpar a seleção antiga.

### Correção 1.8.2 — limpeza da lista salva ao abrir

Ao abrir Buscar ofertas com uma conexão configurada, o catálogo é atualizado automaticamente. Produtos removidos saem do seletor, dos rascunhos locais e das filas, inclusive trechos já concluídos; o cursor é recalculado. Resultados de produtos ativos são preservados. Não é necessário clicar em Carregar meus produtos para remover fichas antigas. Se o catálogo estiver indisponível, a tela não oferece a lista antiga para operação.


### Versão 1.9.0 — atualização geral nas três lojas

Em **Buscar ofertas**, carregue os produtos e use **Iniciar ou continuar atualização geral**. Percorre todos os produtos publicados do filtro atual; abre páginas na Amazon, Mercado Livre e Magazine Luiza, sem Shopee. Mantém progresso em chrome.storage.local, com pausa/continuação; é necessário manter a tela aberta e as contas de afiliado conectadas. Login, captcha e indisponibilidade pausam para intervenção normal na loja.

Examina até oito candidatos por loja, priorizando vendas informadas e menor preço entre resultados compatíveis. Confere cada página, gera o afiliado oficial e salva até duas ofertas por loja/produto quando identidade exata, condição nova e envio nacional forem comprovados. Sem dados de vendas não inventa popularidade; sem comprovação deixa para revisão. Não garante o menor preço de todo o marketplace, frete ou acesso a todos os anúncios. Anúncios já vinculados também são considerados para atualizar preço e afiliado.

A API autentica a extensão e revalida cada gravação automática contra a ficha atual e o OpenSearch. Exige GTIN válido compatível ou evidência de marca/MPN/modelo sem conflitos. Título fornece atributos; descrição fornece identificadores explicitamente rotulados (EAN/GTIN/UPC/MPN/Part Number/código do fabricante/modelo). Texto publicitário sozinho não autoriza vínculo. Múltiplos identificadores incompatíveis bloqueiam confirmação. Shopee, produtos arquivados/inativos/excluídos e falha da busca bloqueiam a automação.

No máximo duas ofertas ativas desta loja podem existir para adicionar uma nova automaticamente. Se a ficha já tem duas, o fluxo atualiza os anúncios já vinculados e deixa substituições por novos anúncios para revisão; não apaga ofertas antigas para abrir vaga. Preserva ofertas de outras lojas. Escritas respeitam intervalo mínimo de 4,1 segundos e controle de concorrência do servidor. A fila não cria novas fichas: complementa ofertas da ficha escolhida.

Atualize a extensão descompactada em chrome://extensions após extrair o ZIP da versão 1.9.0. Não basta atualizar a página do site. ZIP não contém testes nem credenciais.

### Versão 1.9.1 — execução noturna e ficha técnica

A atualização geral também atualiza os valores técnicos coletados nas ofertas cuja identidade foi comprovada, acrescenta campos novos e preserva campos que a loja não informou. Mantém nomes editoriais, SEO e ofertas das demais lojas. Não inventa especificações nem usa uma coleta incerta para completar outra ficha.

Erros de busca/anúncio/afiliado/gravação ficam no relatório e a fila segue. Gravações temporariamente indisponíveis têm até três tentativas com espera; produtos com falhas transitórias têm uma segunda passagem. Após três falhas transitórias de uma loja, há suspensão de consultas por 15 minutos para evitar repetir desafios continuamente. CAPTCHA e login não são contornados: os demais itens continuam e as pendências são registradas. Falha na conexão inicial ainda pode impedir carregar o catálogo.

O relatório JSON contém progresso, ofertas atualizadas por produto/loja, pendências e até mil ocorrências detalhadas recentes. Fichas completas coletadas de produtos concluídos são retiradas do checkpoint para limitar o armazenamento. O limite de duas ofertas considera também as novas tentativas. Use **Baixar relatório da atualização** ao retornar.

A permissão Chrome `power` mantém o sistema acordado enquanto a fila executa e é liberada ao concluir/pausar/fechar a página. Deixe o Chrome e a tela da extensão abertos, computador ligado e internet disponível. A extensão não impede desligamento manual, fechamento do navegador, perda de conexão, bloqueio das lojas ou suspensão imposta pelo sistema.


### Versão 1.9.2 — entrada automática sem ambiguidade

A tela principal agora oferece somente a atualização automática do catálogo com publicação direta das ofertas comprovadas. O preparo que terminava em revisão foi movido para **Modo manual opcional**, fechado por padrão. O painel lateral chama a ferramenta de **Atualização automática**. Mensagens da busca automática não pedem conferência manual. Produtos incertos continuam registrados no relatório enquanto a fila avança.

### Versão 1.9.3 — progresso no painel lateral

O painel lateral mostra o andamento da atualização geral mesmo enquanto a aba ativa é um anúncio: produtos processados, ofertas salvas/atualizadas, ocorrências, produto e etapa atual. O snapshot é atualizado pelo chrome.storage.onChanged, sem consultar a API repetidamente. **Abrir aba da automação** retorna à aba existente validando seu endereço; **Pausar após o anúncio atual** envia a solicitação à fila. Se não houver atualização por dois minutos, o painel informa que é necessário conferir a aba. O progresso continua salvo ao navegar entre lojas.

### Versão 1.9.4 — carregamento e afiliados

Leitura de produto/preço e obtenção de afiliado aguardam cinco segundos e têm até três tentativas no total, com reload nas tentativas seguintes. Após recarregar, a coleta é relida e precisa manter loja/identificador do anúncio; preço indisponível ou mudança de anúncio impedem salvar. O afiliado é obtido antes da decisão final de identidade; obter o link não autoriza publicar uma oferta incerta. Painel diferencia afiliados obtidos de ofertas salvas, e o relatório explicita motivos de identidade insuficiente. Testes simulam falha temporária recuperada, limite de tentativas e verificação depois do reload.

### Versão 1.9.5 — afiliado sem espera fixa

Página pronta é lida imediatamente. Foram removidas as duas esperas obrigatórias de cinco segundos (produto e afiliado). A espera de cinco segundos ocorre somente depois de uma falha, antes do reload; mantém até três tentativas. A coleta completa não é repetida antes de abrir o afiliado na primeira tentativa; após reload, revalida o anúncio e relê os dados. Teste garante zero esperas artificiais em sucesso imediato e duas esperas/reloads quando as três tentativas são necessárias.

### Versão 1.9.6 — gravação de ofertas e retomada das pendências

Corrige duas restrições que impediam salvar ofertas: a ausência da frase de origem do envio não bloqueia mais um anúncio novo (não é apresentada como prova de envio nacional); anúncios explicitamente internacionais continuam recusados. Produto novo continua obrigatório.

A API permite vínculo por marca e modelo completo, com atributos de versão explícitos compatíveis nas famílias suportadas, mesmo sem EAN/MPN. Acessórios, códigos regionais, modelos e atributos divergentes são bloqueados. Famílias sem regra de atributos permanecem conservadoras. Anúncios ativos já vinculados por identificador exato podem ser atualizados sem novo GTIN, sem ignorar conflitos. União de fichas permanece com regras próprias mais fortes.

Ao continuar um checkpoint de versões anteriores, a fila recoloca os produtos registrados como pendentes antes dos restantes. Mantém os identificadores já salvos e o limite por loja. Não recupera afiliados de coletas completas que versões antigas descartaram; é preciso reler essas páginas. Campo de origem não informado deve ser conferido na loja.

### Versão 1.9.7 — identidade ComparaCel

Logo oficial branca/lima, cabeçalhos violetas, ações principais lima, Inter local e ícones da marca no Chrome. Identidade aplicada às telas de coleta, preços e automação. As permissões e os fluxos de coleta permanecem os mesmos. Para atualizar a instalação manual, substitua a pasta pelos arquivos novos e clique em Recarregar em chrome://extensions; a chave e as filas ficam no armazenamento da extensão, desde que ela não seja removida.

### Versão 1.9.8 — Inter em toda a extensão

Inter local aplicada explicitamente ao corpo, campos, seletores e botões, além dos indicadores do ComparaCel nas páginas das lojas. O arquivo da fonte é disponibilizado somente às origens já atendidas pelos indicadores; não há nova permissão de navegação.


### 1.9.9 — atualização automática somente de produtos novos

A atualização geral grava cada oferta validada diretamente na base, sem aprovação manual. A leitura descarta títulos e condições de usados, seminovos, recondicionados, reembalados e mostruário; condição desconhecida é ignorada antes da geração de afiliado. A condição é conferida novamente quando a página recarrega. Ocorrências ficam no relatório, sem bloquear as demais ofertas.


### 1.9.10 — uma oferta por loja e diagnóstico de salvamento

Na atualização geral, prioriza o menor preço entre os candidatos compatíveis e salva no máximo uma oferta por loja e produto. Confere a identidade antes de gerar afiliados, exibe a última falha no painel lateral e retoma pendências com os contadores da nova execução. A API também normaliza as flexões de cor, como preta/preto, que causavam falsas divergências em anúncios já vinculados.


### 1.9.11 — completar afiliados dos produtos cadastrados

A fila trabalha com os produtos existentes e busca o mesmo modelo somente nas lojas sem afiliado válido. Mantém as lojas já preenchidas, limita a uma oferta nova por loja e salva diretamente na ficha existente. O leitor Amazon reconhece a condição NEW do estado vas-base-vm ligado ao ASIN da página e os campos de condição da oferta selecionada; não interpreta botão de compra como comprovação de novo.


### 1.9.12 — busca por identidade do catálogo

Consultas compactas por marca e modelo da ficha técnica em todas as lojas, com nova consulta quando não houver candidato compatível. Descarta usados/recondicionados no cartão da busca e não recupera esses anúncios pelo leitor alternativo. Usa modelo explícito para aceitar títulos curtos sem depender de palavras de marketing. Trabalha uma loja por vez e salva antes de buscar na próxima. A API aceita modelo de fabricante nominal com marca e variantes comprovadas; o ranking do OpenSearch não bloqueia uma identidade exata já comparada com a ficha. Cor, voltagem, capacidade e versões divergentes continuam recusadas.


### 1.9.13 — consulta pelo título completo cadastrado

Todas as lojas recebem o título completo da ficha existente. A busca não troca o título por marca/modelo, não retira palavras e não faz uma segunda consulta abreviada. A comparação técnica dos resultados, o descarte de usados e o salvamento na ficha original continuam ativos.

## Completar produtos com apenas um link (1.9.16)

Em **Atualização automática**, carregue os produtos e mantenha a fila **Produtos com apenas um link de afiliado/oferta**. A contagem mostra quantas fichas entram, incluindo produtos que só têm KaBuM. A fila é definida no início; obter o segundo link não impede a busca da terceira loja no mesmo produto. O modo **Todos os produtos com lojas faltantes** também inclui fichas com dois ou mais links.

Cada loja segue busca pelo título completo → leitura da oferta → condição de novo → correspondência no Laravel → obtenção do afiliado → gravação na ficha existente. Uma oferta por loja, pelo menor preço compatível. Os links existentes são preservados. O relatório registra a etapa de cada produto/loja; uma falha não equivale a oferta salva.

Se a vitrine Magazine Você retornar erro ou não puder ser lida, a extensão tenta a busca oficial Magalu com o mesmo título. Ao coletar no site oficial, compõe o link da vitrine `magazinecomparacel`, conservando produto e vendedor. CAPTCHA/login pausa a fila no produto atual: resolva na aba da loja e retome. Não há resolução automática dessas verificações. Falhas repetidas também pausam, em vez de suspender uma loja e avançar por centenas de produtos.

A extensão mantém a fila e os anúncios em andamento entre pausas. O catálogo grande fica separado dos checkpoints frequentes para reduzir a gravação no Chrome. Instalar esta versão requer substituir os arquivos, recarregar em `chrome://extensions` e reabrir a aba da automação. Não há execução no Chrome do usuário a partir do servidor.

## Análise e coleta em 1.9.17

A atualização de ofertas usa comparação direta com a ficha escolhida, por marca e título/modelo compatíveis. Campos ausentes não impedem a análise; modelos e variantes explicitamente diferentes são recusados. A tela informa a etapa por loja e o preço efetivamente coletado, antes da gravação. R-32 não é tratado como modelo de ar-condicionado, e 9.000/12.000 BTUs são variantes distintas.

No SiteStripe, a cópia funciona também quando não existe seletor de formato. Falta de login de afiliado, SiteStripe ou tag correta pausa com a aba preservada, evitando abrir repetidamente novos anúncios sem obter o afiliado. Resolva na mesma aba e retome a fila.

## Escolha na busca e cópia cuidadosa (1.9.18)

A automação classifica os anúncios compatíveis pela proximidade do título com a ficha, considerando o modelo. Entre títulos com pontuação semelhante, prioriza o menor preço. Códigos de modelo explicitamente diferentes não são abertos como candidatos equivalentes.

Na Amazon e no Mercado Livre, aguarda até 12 segundos pelos controles de afiliado e até 30 segundos pela geração do link. Valida o formato, conta/tag na Amazon e anúncio antes de salvar. Na Magalu, mantém o vínculo da vitrine e do vendedor. Após obter o link, relê preço, produto e condição de novo; uma mudança de anúncio ou vendedor interrompe a gravação.

## Confirmação e sincronização da execução (1.9.19)

Na atualização automática, a aba do anúncio fecha somente após a API confirmar a gravação. Se a captura do afiliado ou a gravação falhar, a fila pausa mantendo a aba aberta e o afiliado já capturado no checkpoint. O painel exibe **Ver afiliado salvo** após a confirmação.

**Elegíveis agora** é a seleção atual do catálogo. **Execução salva** é a lista com seu cursor e histórico. Ao continuar, produtos elegíveis que ainda não estão na execução são acrescentados, preservando o cursor e as ofertas salvas. **Incluir produtos restantes na execução** atualiza a seleção e sincroniza os IDs sem iniciar a coleta. As contagens podem variar quando um produto deixa de ter apenas um link após receber novas ofertas; seu histórico não é apagado.

O painel lateral mostra a versão do manifesto instalado. Um rótulo antigo fixo em versões anteriores podia mostrar 1.9.13 mesmo com os arquivos mais novos.


## 1.11.0 — execução separada por marketplace

Em **Atualização automática**, escolha **Marketplace desta execução** e a tarefa:

- **Atualizar preços e buscar links faltantes**: confere os anúncios existentes da loja selecionada e pesquisa os produtos que ainda não têm um afiliado válido nela.
- **Somente atualizar os links existentes**: confere preços e disponibilidade, sem iniciar buscas por novos anúncios.
- **Somente buscar links faltantes**: preserva os anúncios já preenchidos e busca somente o que falta nessa loja.

Amazon, Mercado Livre e Magazine Luiza permitem manutenção e busca. Shopee e KaBuM ficam na atualização dos anúncios cadastrados. O modo geral mantém a operação anterior.

Cada combinação de loja e tarefa tem uma fila salva. Pause a execução antes de alternar a loja; ao voltar, o progresso anterior é recuperado. A atualização de uma loja não abre nem altera os anúncios de outra. Na Amazon, mantenha a conta e a tag `comparacel06-20` selecionadas no SiteStripe. Na Magalu, os novos links usam a vitrine `magazinecomparacel`.

Para instalar, extraia o ZIP 1.11.0 na pasta utilizada pela extensão, clique em **Recarregar** em `chrome://extensions` e reabra a tela de atualização automática. O token e as filas do Chrome são preservados ao recarregar a mesma instalação.


## 1.11.1 — busca e comparação gerais pelo título

A busca continua usando o título completo do catálogo. O leitor Amazon também reconhece links patrocinados que apontam para um ASIN válido na própria Amazon. Textos genéricos como “novo e usado” não descartam automaticamente um anúncio novo; a condição é conferida na página individual.

A comparação de ofertas vale para todas as categorias: características declaradas no título original são restrições; cor, voltagem, capacidade e outras características omitidas no título não viram restrições por causa de detalhes ocultos da ficha técnica. No anúncio encontrado, um valor explícito no título tem prioridade sobre uma tabela técnica contraditória ou parcial. Marca, modelo, gerações e diferenças explícitas continuam sendo conferidos no servidor.

O relatório e o painel lateral exibem os motivos de descarte. Uma segunda aba ociosa não deve substituir o indicador de uma execução em andamento por “pausada”.

## 1.11.2 — até seis candidatos por produto e loja

A automação abre os candidatos da mesma busca em ordem de compatibilidade. Se a página não comprovar a correspondência, tenta o próximo, até seis anúncios distintos. Para ao salvar uma oferta válida. As tentativas ficam salvas por produto e loja, inclusive ao pausar ou passar pela fila de pendências. Login e CAPTCHA continuam exigindo intervenção.

## 1.11.3 — correção de modelos extraídos de características

O comparador deixa de interpretar termos como BTU 3 (de 3 em 1), Voice 9 e Free 385 como códigos de fabricante. Pendências são reavaliadas com a regra corrigida; ofertas existentes são preservadas.

## 1.11.4 — consulta enriquecida com marca e modelo

A URL da busca mantém todas as características do título e acrescenta marca e código de modelo cadastrados quando faltarem. Não duplica códigos já presentes nem acrescenta outro modelo a um título com código próprio. Referências puramente numéricas, textos inválidos e cores ou voltagens omitidas no título não estreitam a busca. A conferência na página individual e o limite de seis candidatos continuam ativos.

## 1.12.0 — versões da mesma marca e linha

A automação passa a buscar pela linha, sem exigir cor, voltagem ou capacidade idênticas. Cada oferta preserva o título e as características da versão na loja. O catálogo mantém gerações e modelos principais diferentes separados. A consulta prioriza as versões mais próximas e tenta até seis candidatos por produto e loja. Recarregue os produtos depois de instalar esta versão para receber os grupos e os endereços canônicos atualizados.

## 1.12.1 — códigos no final do título

Quando o título principal não apresenta o modelo, o código após o separador também é usado para distinguir famílias. Isso mantém separados modelos como os coolers NH-U12A e NH-D9L.

## 1.12.2 — até dez candidatos

A automação confere até dez anúncios distintos por produto e loja e para ao salvar uma oferta válida. O contador usa o mesmo limite da execução. O progresso é preservado: seis tentativas já realizadas deixam até quatro candidatos adicionais na retomada.

## 1.12.3 — opções de compra da Amazon e nomes de ar-condicionado

Quando o preço principal está ausente, a extensão abre as opções de compra e lê a oferta nova de menor preço para o mesmo ASIN. Recusa condições usadas, origem internacional identificada e preços de recomendações. Reconfere a oferta após copiar o afiliado, sem adicionar itens ao carrinho. As variantes HW, Hi Wall, High Wall, Fr e QF são normalizadas na comparação por linha. Pendências anteriores são reavaliadas com até dez candidatos.

## 1.12.4 — cinco candidatos e leitura do preço nas opções

Limite de cinco candidatos por produto e loja, incluindo tentativas já salvas. Corrige a leitura quando o próprio elemento aod-price contém o preço, inclusive com reais e centavos separados.

## 1.12.5 — preço alternativo com campo acessível vazio

Ignora espaços no campo a-offscreen e usa reais e centavos do preço visível nas opções de compra. Mantém cinco candidatos.

## 1.12.6 — preço principal validado e painel fechado antes do afiliado

Um campo principal vazio não impede mais a leitura das opções. O mesmo leitor valida o preço na preparação e captura. Fecha as opções de compra antes de acionar o SiteStripe. Mantém cinco candidatos.

## 1.13.0 — Shopee e aproveitamento das coletas

Na execução por loja, Shopee agora pesquisa no portal de afiliados, abre os detalhes e lê preço e link completo fornecido pelo próprio portal autenticado. Usa o cliente carregado pelo portal para preservar os mecanismos normais de sessão e verificação; não lê cookies, não gera tags e não contorna login/CAPTCHA. A interface atual foi inspecionada nos módulos públicos `app.8ce49532.js`, `product_offer.767118ac.js` e `product_offer_detail.6373e603.js`. Login ausente ou interface incompatível pausa a execução. Não houve validação na conta real autenticada nesta publicação; os testes usam respostas controladas e os caminhos/campos observados no código público.

Preço individual, condição de novo e identidade precisam ser confirmados. Intervalos de preço, usados e internacionais identificados não são publicados. Quando esses dados faltam, a automação registra o motivo e preserva os links existentes.

Os cinco candidatos agora priorizam a ficha buscada e podem incluir outros resultados relevantes para aproveitar a coleta. Um anúncio que não serve à ficha original pode ser associado ao produto correto ou criar um produto novo já publicado, sem aprovação manual. Categoria é identificada pelo item vendido; não é herdada da ficha procurada. Novos cadastros precisam de imagem importada, preço, afiliado e correspondência deduplicada pelo servidor. A edição manual continua criando rascunhos. Os contadores e o relatório distinguem ofertas da ficha original, coletas reaproveitadas e novos produtos publicados. O resultado de outra ficha não completa indevidamente a busca atual.


## 1.13.1 — Aproveitamento e busca Magalu

Resultados com títulos diferentes também podem entrar nas cinco tentativas de coleta para cadastro próprio, após os candidatos compatíveis. Uma busca Magalu vazia tenta o site oficial e depois um título curto (até seis palavras). O relatório mostra o motivo final da recusa. Cadastro automático mantém validação de categoria, imagem, preço, condição e afiliado; acessórios continuam fora do catálogo. Testes de seleção, reaproveitamento, coleta DOM Magalu e fluxo por loja aprovados. Sessão real do usuário ainda precisa validar os resultados.

## 1.13.2 — Coleta manual separada da automação

O painel lateral abre em **Coleta manual**. O acompanhamento da fila fica na aba **Automação**; notificações da execução não trocam o modo nem substituem o nome, afiliado ou formulário da coleta manual. Alternar entre as duas abas preserva o formulário.

Enquanto uma automação está em execução, abrir o painel não coleta automaticamente a aba que a fila estiver usando. Na coleta manual, abra o anúncio desejado e clique em **Coletar página aberta**. O rascunho é salvo por aba/endereço; coletar outro anúncio não sobrescreve o rascunho da aba anterior. A obtenção manual do afiliado usa a aba em que o produto foi coletado, mesmo que a automação altere o foco do navegador; se essa aba mudar de endereço, o link é recusado até nova coleta.

Antes de atualizar/recarregar a extensão, pause a execução pela aba da automação e aguarde o anúncio atual terminar. Depois da atualização, retome a fila salva na aba própria. A atualização dos arquivos não controla a extensão já instalada no navegador.

## 1.13.3 — Recusar sugestão e importar como novo

Sugestões por nome não são mais selecionadas automaticamente. A extensão mantém **Importar como produto novo**, com categoria editável, até o usuário escolher uma ficha existente. Ao escolher uma sugestão, o botão **Não é este produto — importar como novo** desfaz a seleção e restaura a categoria escolhida para o novo produto, sem apagar a captura ou o afiliado. A recusa é local ao rascunho e não altera a ficha sugerida.

Um anúncio efetivamente vinculado pelo identificador continua identificado como cadastrado; esse vínculo não pode ser removido criando uma duplicata pelo botão de recusar sugestões. A categoria da ficha existente permanece protegida na atualização de ofertas. Para mudar a categoria de um produto já cadastrado, use a edição do produto no painel.

## 1.13.4 — Novas coletas publicadas automaticamente

A API de importação passa a publicar produtos novos com oferta válida na importação manual, além do fluxo automático. A publicação acontece no servidor e vale também para extensões anteriores conectadas ao site atualizado. A versão 1.13.4 atualiza o aviso do painel para refletir esse comportamento.

O estado de publicação de produtos já cadastrados é preservado ao adicionar ofertas ou atualizar informações. Preço, categoria, link de afiliado e demais validações da importação continuam obrigatórios. A invalidação do catálogo é executada após salvar. Produtos antigos pendentes não são publicados em massa por essa mudança.

## 1.16.0 — escolher o que atualizar e lote contínuo

Em **Atualizar preços**, o bloco **O que atualizar?** define o que cada oferta grava além de preço e disponibilidade (sempre atualizados): **Ficha técnica**, **Imagem principal** e **Link de afiliado**. O padrão é somente preço: o afiliado, a ficha e a imagem cadastrados são mantidos. A escolha fica salva na extensão. Extensões antigas, que não enviam a escolha, continuam renovando a ficha técnica como antes.

Com **Link de afiliado** marcado, uma falha ao gerar o link (botão de afiliados ausente, SiteStripe deslogado, tag diferente) não pausa mais o lote: o preço é salvo, o link anterior é mantido e a oferta aparece em **Repetir falhas de afiliado**.

**Não pausar sozinho** (ligado por padrão): captcha, login, página que não carrega ou sequência de anúncios sem preço registram a falha e deixam só aquela loja descansando (5 min, dobrando até 1 h) enquanto as outras seguem. Falhas temporárias do site (429, 5xx, rede) são repetidas na mesma oferta com espera crescente. Chave inválida/sem permissão e servidor desatualizado continuam pausando.

**Modo contínuo**: ao terminar a fila, repete uma vez as falhas temporárias, espera o intervalo escolhido e recarrega a fila começando pelos preços mais antigos. O histórico das últimas 30 rodadas fica no progresso salvo. A fila intercala as lojas para que o intervalo entre anúncios de uma mesma loja não atrase as demais. Enquanto o lote roda, a extensão pede ao sistema para não suspender o computador (a tela pode desligar). Anúncios do Mercado Livre com aviso de **Anúncio pausado/finalizado** são marcados como indisponíveis em vez de terem o preço antigo salvo.

**Velocidade** (Execução): *Segura* mantém 7–15 s entre anúncios da mesma loja; *Rápida* (padrão) usa 2,5–5 s e já abre a próxima oferta em uma aba de fundo enquanto a atual é gravada; *Máxima* não espera entre anúncios. No modo só preço, o preço é lido assim que aparece, sem esperar anúncios e imagens da página terminarem de carregar. O servidor novo aceita gravações do lote a cada 1 s (antes 4 s). O contador mostra o tempo médio por oferta e a previsão de término.

Publique também a API do site: imagem em lote e a escolha de não renovar a ficha dependem do servidor novo (`batchFields` em `?capabilities=1`).

## 1.16.1 — Magazine Luiza removida

A Magazine Luiza deixou de ser loja parceira em 07/12/2026. A extensão não pede mais acesso a `magazinevoce.com.br` nem a `magazineluiza.com.br`, não coleta páginas da Magalu e não oferece mais a loja na busca de ofertas, na automação nem na atualização em lote. Links da Magalu não são reconhecidos como produto ou afiliado. O servidor também recusa importações da Magalu. As menções nas seções anteriores descrevem versões antigas.

## 1.17.0 — Nova identidade visual

Telas refeitas com a marca de 2026-12 (Azul Profundo, Azul Vibrante, Verde Economia; Manrope nos títulos, Inter no texto). A coleta, a automação e o lote funcionam como na 1.16.1. A ação principal fica no topo de cada tela, as explicações longas foram para **Como funciona** e a versão exibida vem sempre do `manifest.json`. As cores ficam no início de `popup.css`; `listing.css` repete as que usa porque roda dentro das páginas das lojas.

## 1.18.0 — Amazon pela API oficial

O site atualiza os preços da Amazon a cada seis horas pela API oficial, então a extensão deixou de fazer isso: a Amazon saiu de **Atualizar preços** (uma fila antiga continua sem ela) e a automação não abre mais páginas da Amazon para conferir preço. A exceção são produtos desativados, cuja compatibilidade ainda é conferida antes de voltar à vitrine. Ao cadastrar, o servidor busca o preço na API (depois nas opções de compra) e monta o link com a tag `comparacel06-20`; o preço lido na página só vale se a Amazon não responder. O SiteStripe não é mais usado. A busca de ofertas que faltam continua incluindo a Amazon.

## 1.19.0 — Shopee pela API oficial

O site atualiza os preços da Shopee a cada seis horas pela API oficial de afiliados, então a automação não abre mais anúncios da Shopee para conferir preço; como na Amazon, a exceção são produtos desativados. A busca de ofertas que faltam continua usando o portal de afiliados, com login.

Ao coletar um anúncio da Shopee, o link de afiliado é buscado na API pelo servidor e preenchido no campo (`?shopeeAffiliate=<página>`). Anúncio já vinculado mantém o link salvo; **Obter link de afiliado da Shopee** busca de novo. Se a API não responder ou não tiver o anúncio, cole o link como antes. O site precisa de `SHOPEE_AFFILIATE_APP_ID` e `SHOPEE_AFFILIATE_SECRET`.

Em **Atualizar preços**, a Shopee vem desmarcada. Marque-a para conferir o que a API não informa: preço no Pix e anúncios com preço por variação.
