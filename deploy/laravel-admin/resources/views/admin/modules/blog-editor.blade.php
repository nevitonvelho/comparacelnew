@extends('admin.layout')
@section('title', $title)
@section('content')
<div class="actions"><a class="button" href="{{ route('admin.module', 'blog') }}">← Todos os artigos</a></div>
<h1>{{ $title }}</h1>
<p id="blog-editor-status" role="status">Carregando editor…</p>
<section id="blog-editor" class="card" data-slug="{{ $slug ?? '' }}" hidden>
<nav class="blog-tabs" role="tablist" aria-label="Edição do artigo">
<button type="button" role="tab" id="blog-tab-pauta" data-blog-tab="pauta" aria-controls="blog-panel-pauta" aria-selected="true" tabindex="0">Pauta e IA</button>
<button type="button" role="tab" id="blog-tab-produtos" data-blog-tab="produtos" aria-controls="blog-panel-produtos" aria-selected="false" tabindex="-1">Produtos</button>
<button type="button" role="tab" id="blog-tab-conteudo" data-blog-tab="conteudo" aria-controls="blog-panel-conteudo" aria-selected="false" tabindex="-1">Conteúdo</button>
<button type="button" role="tab" id="blog-tab-capa" data-blog-tab="capa" aria-controls="blog-panel-capa" aria-selected="false" tabindex="-1">Capa</button>
<button type="button" role="tab" id="blog-tab-publicacao" data-blog-tab="publicacao" aria-controls="blog-panel-publicacao" aria-selected="false" tabindex="-1">Publicação</button>
</nav>
<section id="blog-panel-pauta" role="tabpanel" aria-labelledby="blog-tab-pauta" data-blog-panel="pauta">
<h2>Pauta e geração com IA</h2>
<form id="blog-ai"><label>Assunto<input name="topic" required></label><div class="pair"><label>Tipo<select name="contentType"><option value="product-guide">Guia de compra</option><option value="informational">Informativo</option><option value="seo">SEO</option></select></label><label>Palavra-chave<input name="keyword"></label></div><div class="actions"><button data-action="ideas">Sugerir ideias</button><button data-action="products">Buscar produtos para o post</button><button data-action="draft" class="primary">Gerar artigo com produtos</button></div><p>Use a palavra-chave para encontrar produtos do catálogo. Ao gerar sem seleção, buscamos até 8 modelos com ofertas ativas. Revise o texto e as fontes antes de publicar.</p><fieldset><legend>Palavras-chave do concorrente (opcional)</legend><label>CSV exportado do Ubersuggest<input id="blog-keyword-file" type="file" accept=".csv,text/csv"></label><p>Importe as palavras-chave de uma única página (até 100 termos e 200 KB). A importação não gera conteúdo nem usa créditos de IA. Escolha um termo principal; os demais ajudam a orientar o artigo sem repetição artificial.</p><p id="blog-keyword-status" role="status">Nenhum CSV importado. Os dados ficam nesta sessão do editor; importe novamente se recarregar a página.</p><button id="blog-keyword-clear" type="button" hidden>Remover pesquisa importada</button><div id="blog-keyword-preview" class="table-wrap"></div></fieldset><p>A geração prepara um rascunho para revisão. Indexação e posições no Google não são garantidas.</p><div id="blog-ai-results"></div></form>
</section>
<form id="blog-form" novalidate>
<input name="productIds" type="hidden">
<section id="blog-panel-produtos" role="tabpanel" aria-labelledby="blog-tab-produtos" data-blog-panel="produtos" hidden>
<h2>Produtos do artigo <span id="blog-product-count">0 de 8</span></h2><p id="blog-product-status" role="status">Busque produtos na aba Pauta e IA ou gere um artigo para selecionar automaticamente.</p>
<div class="pair"><label>Categoria do catálogo<select id="blog-catalog-category"><option value="">Todas as categorias</option></select></label><label>Nome ou modelo (opcional)<input id="blog-catalog-query" maxlength="120" placeholder="Ex.: PlayStation, Xbox, Samsung"></label></div><div class="actions"><button id="blog-catalog-search" type="button">Buscar no catálogo</button></div><p>Escolha uma categoria para listar produtos com ofertas ativas. A busca manual não altera a palavra-chave nem os produtos já selecionados. Exibimos até 30 resultados; refine pelo nome ou modelo quando necessário.</p>
<h3>Selecionados</h3><div id="blog-product-selection" class="blog-product-grid"></div>
<h3>Resultados da busca</h3><div id="blog-product-candidates" class="blog-product-grid"></div>
</section>
<section id="blog-panel-conteudo" role="tabpanel" aria-labelledby="blog-tab-conteudo" data-blog-panel="conteudo" hidden>
<h2>Conteúdo do artigo</h2><label>Título<input name="title" maxlength="180" required></label><label>URL<input name="slug" maxlength="140" pattern="[a-z0-9]+(-[a-z0-9]+)*" required></label><label>Descrição<textarea name="description" maxlength="320"></textarea></label><label>Introdução<textarea name="introduction" maxlength="6000" data-blog-rich-text></textarea></label>
<p>Use + para inserir blocos e selecione um trecho para formatá-lo. Vincule produtos às seções para manter as ofertas automáticas.</p><div id="blog-section-rows" class="rows"></div><button type="button" data-add-row="blog-section">Adicionar seção</button>
<h3>Fontes consultadas</h3><div id="blog-source-rows" class="rows"></div><button type="button" data-add-row="blog-source">Adicionar fonte</button>
</section>
<section id="blog-panel-capa" role="tabpanel" aria-labelledby="blog-tab-capa" data-blog-panel="capa" hidden>
<h2>Capa do artigo</h2><label for="blog-cover-product">Produto de referência da capa</label><select id="blog-cover-product" name="coverProductId"><option value="">Automático: produto com a maior oferta ativa</option></select><p class="muted">Escolha um produto do artigo para usar sua foto como referência. No modo automático, usamos a maior oferta ativa. A imagem é gerada sem texto sobreposto.</p>
<div class="actions"><button id="blog-image" type="button" class="primary">Gerar imagem de capa</button></div>
<div class="blog-cover-preview"><p id="blog-cover-status" role="status">A prévia da capa aparecerá aqui antes de salvar.</p><img id="blog-cover-preview" alt="Prévia da capa do artigo" hidden></div>
<label>Imagem de capa (HTTPS)<input name="coverUrl" type="url"></label><label>Descrição da imagem<input name="coverAlt" maxlength="250"></label>
</section>
<section id="blog-panel-publicacao" role="tabpanel" aria-labelledby="blog-tab-publicacao" data-blog-panel="publicacao" hidden>
<h2>Publicação e autoria</h2><div class="pair"><label>Categoria<input name="category" maxlength="100" value="Guias de compra" required></label><label>Autor<input name="author" maxlength="120"></label></div><label>Sobre o autor (opcional)<textarea name="authorBio" maxlength="800"></textarea></label><label>Situação<select name="status"><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="scheduled">Agendado</option></select></label><label>Data de publicação<input name="publishAt" type="datetime-local"></label><label><input name="reviewed" type="checkbox"> Revisei as informações, fontes e conteúdo antes de publicar.</label>
</section>
<div class="editor-tools actions blog-editor-actions"><button class="primary">Salvar artigo</button><button id="blog-preview" type="button">Prévia do conteúdo</button><span class="muted">Salve para aplicar as alterações e a capa.</span></div><div id="blog-preview-content" class="content-preview" hidden></div>
</form>
</section>
@endsection
