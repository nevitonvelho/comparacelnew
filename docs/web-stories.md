# Web Stories do ComparaCel

> **Histórico.** Em 27/12/2026 as telas de Web Stories saíram do painel; as novas serão feitas no WordPress. As stories já publicadas continuam em `/stories`.

O módulo Web Stories usa a permissão existente `blog.manage`. A lista fica em `/painel/stories`; criação e edição têm páginas próprias. Artigos publicados incluem o atalho “Criar Web Story”. A geração pela Responses API adapta apenas os fatos do artigo publicado e revisado, cria de 6 a 8 telas e retorna um rascunho sem gravar nem publicar automaticamente.

O editor permite alterar títulos/textos, URLs e descrições de imagens, produto de referência, enquadramento, ordem e quantidade de telas (4–12). Título e texto juntos têm limite de 180 caracteres por tela. A prévia para celular acompanha as mudanças e permite navegar pelas telas antes de salvar. A geração vertical reutiliza a integração de capas, regras de composição por categoria, foto de referência e limites existentes, com saída 9:16 e sem texto incorporado. A geração por tela é explícita; não há repetição paga automática.

A capa 3:4 pode ser gerada por IA em 768×1024 com um produto de referência escolhido no editor. Uma opção separada reaproveita a primeira tela apenas quando sua imagem já é vertical; imagens horizontais/quadradas são recusadas para evitar faixas vazias. O reaproveitamento não faz chamada de IA. Na publicação, o servidor confere que a capa é uma imagem do armazenamento permitido, com dimensões e proporção adequadas. As imagens de produto usam enquadramento que preserva o produto inteiro; fotos de ambiente podem preencher a tela. Capas e imagens podem ser vistas no editor antes de salvar.

Cada story fica em `webStories/{slug}`, com revisão otimista e auditoria. Para publicar, exige autoria, revisão, capa e imagens/descrições em todas as telas. IDs de produto devem pertencer ao artigo de origem. O artigo de origem precisa estar público no momento da publicação. Rascunhos não aparecem na listagem pública, sitemap ou URL individual; retirar um story para rascunho retira sua URL pública imediatamente.

As URLs `/stories/{slug}` são documentos AMP completos servidos por Route Handler, sem hidratação ou scripts Next.js, com canonical próprio, metadados sociais, JSON-LD e logo raster quadrado. O conteúdo é escapado no HTML e não permite scripts vindos dos campos. A última tela tem um único botão para o artigo de origem com parâmetros UTM (`utm_source=web_story`), permitindo atribuição em uma ferramenta de analytics quando configurada. Não há promessa de tráfego, posições ou aparição no Discover.

A listagem `/stories`, o link no blog, o sitemap principal e `/stories/sitemap.xml` permitem descoberta. Para acompanhar o piloto, confira indexação e impressões no Search Console e tráfego com a origem `web_story` no analytics. Não há coleta nova de dados pessoais ou painel próprio de métricas nesta versão.

Validação: HTML com o validador oficial AMP; testes de esquema, escape, metadados, CTA, geração simulada, segurança dos endpoints, conflitos de revisão, publicação/retirada e imagens verticais. Navegador: geração, imagem por tela, capa, prévia, reordenação, salvamento/reabertura e layout móvel.

Referências: https://developers.google.com/search/docs/appearance/enable-web-stories ; https://developers.google.com/search/docs/appearance/web-stories-content-policy ; https://amp.dev/documentation/components/amp-story ; https://developers.openai.com/api/reference/resources/images/methods/edit

Publicação em 25/10/2026: release `20261025-web-stories` no frontend, integrações e painel. Build de produção aprovado, HTML AMP simulado e real aprovados no validador oficial, player AMP real renderizado em celular com navegação por toque conferida, endpoints administrativos protegidos e URLs públicas verificadas. O teste real criou o rascunho “Como escolher ar-condicionado para casa”, com sete telas, uma fotografia IA vertical 864×1536 e capa 768×1024; ele não foi publicado automaticamente. O rascunho está disponível na lista do painel para revisão.

Conferência final do player: imagem efetivamente carregada e decodificada, área visual preenchendo a tela e avanço por toque aprovados com o rascunho real. O player usa `amp-img layout="fill"`; a prévia aplica o mesmo posicionamento das fotos de produto em modo `contain`.

Versão final ativa: `20261025-stories-player` no frontend e painel; serviço de integrações em `20261025-web-stories`. Verificação pós-publicação: serviços ativos, páginas públicas disponíveis e login obrigatório nos endpoints administrativos.

Ajuste de capas: geração `story-poster` entrega 3:4 preenchido, com a foto real do produto como referência e sem tipografia sobreposta; o seletor permite escolha manual ou automática pela maior oferta ativa. A opção de reaproveitamento agora corta somente imagens já verticais, sem adicionar faixas. O link Web Stories foi integrado à navegação alinhada do blog.

A capa criada por IA também é aplicada automaticamente ao fundo da primeira tela, com enquadramento preenchido e prévia selecionando a tela inicial. Capas já existentes podem ser aplicadas pelo botão “Aplicar capa ao fundo da primeira tela”, sem chamada adicional de IA. As duas alterações ficam no formulário e só são persistidas com Salvar story. O fluxo foi validado em navegador, incluindo reabertura e aplicação de capa existente sem nova geração.

Sincronização definitiva: a primeira tela usa a capa do story também na renderização pública, mesmo quando documentos antigos ainda contêm outra URL no primeiro bloco. A validação de salvamento normaliza a primeira imagem e seu enquadramento; o editor faz o mesmo ao reabrir ou editar a URL da capa. As demais telas mantêm suas próprias imagens. Não há nova geração nem alteração automática do texto ou da situação do story.

Fundo de todas as telas: `coverBackground` é verdadeiro por padrão, inclusive para stories antigos sem esse campo. Player e prévia usam a capa em todas as telas quando a opção está ativada. A configuração “Usar a capa como fundo de todas as telas” permite desativar esse comportamento para usar imagens individuais. As imagens individuais são preservadas no cadastro, e os textos, ordem e links não são alterados. Testes cobrem todas as imagens do HTML e o avanço da prévia com fundo comum e individual.

A opção de fundo foi refinada para as telas gerais: `coverBackground` só aplica a capa quando a tela não tem `productId`. Telas vinculadas a produto preservam sua foto e enquadramento individuais no player e na prévia. As fotos originais permanecem no cadastro. A identificação por vínculo evita que descrições de modelos específicos mostrem a capa de outro produto. Testes incluem tela geral, produto com foto própria e retorno à tela geral.
