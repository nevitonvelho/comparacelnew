@extends('admin.layout')
@section('title', $product ? 'Editar produto' : 'Novo produto')
@section('content')
<h1>{{ $product ? 'Editar produto' : 'Novo produto' }}</h1><p><a href="{{ route('admin.products') }}">← Produtos</a></p>
<form id="product-form" class="card">
<div class="pair"><label>Nome<input name="name" required maxlength="300"></label><label>Identificador / URL<input name="id" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="400" @readonly($product)></label></div>
<label>Descrição<textarea name="description" maxlength="50000"></textarea></label>
<div class="pair"><label>Marca<select name="brandId" required><option value="">Escolha</option>@foreach($brands as $brand)<option value="{{ $brand['id'] }}">{{ $brand['name'] ?? $brand['id'] }}</option>@endforeach</select></label><label>Categoria<select name="category" required><option value="">Escolha</option>@foreach($categories as $category)<option value="{{ $category['slug'] ?? $category['id'] }}">{{ $category['name'] ?? $category['id'] }}</option>@endforeach</select></label></div>
<div class="product-preview"><span class="product-thumb is-missing" id="product-preview"><img id="product-preview-image" alt="Prévia da imagem do produto" hidden referrerpolicy="no-referrer"><span class="image-fallback">Sem imagem</span></span><div><strong>Imagem do produto</strong><p class="muted">A prévia acompanha a URL e as imagens enviadas.</p></div></div><label>Imagem cadastrada (URL)<input name="imageUrl" type="url"></label><label>Enviar imagem JPG, PNG ou WebP<input id="product-image" type="file" accept="image/jpeg,image/png,image/webp"></label><button type="button" id="upload-product-image">Enviar imagem</button>
<div class="pair"><label>Índice ComparaCel<input name="overallScore" type="number" min="0" max="10" step="0.1" value="0"></label><label><input name="isActive" type="checkbox"> Publicado no site</label></div>
<label>Título SEO<input name="metaTitle" maxlength="70"></label><label>Descrição SEO<textarea name="metaDescription" maxlength="160"></textarea></label>
<h2>Ficha técnica</h2><div id="spec-rows" class="rows"></div><button type="button" data-add-row="spec">Adicionar especificação</button>
<h2>Ofertas</h2><div id="offer-rows" class="rows"></div><button type="button" data-add-row="offer">Adicionar oferta</button>
<h2>Pontos positivos e negativos</h2><div id="highlight-rows" class="rows"></div><button type="button" data-add-row="highlight">Adicionar ponto</button>
<div class="editor-tools actions">@if(in_array($product ? 'products.edit' : 'products.create',request()->attributes->get('adminAccess')['permissions'] ?? [],true))<button class="primary">Salvar e atualizar catálogo</button>@endif @if($product)<a class="button" href="{{ config('admin.frontend_url') }}/produto/{{ $product['id'] }}" target="_blank" rel="noopener">Ver no site ↗</a>@if(in_array('products.delete',request()->attributes->get('adminAccess')['permissions'] ?? [],true))<button id="delete-product" type="button" class="danger">Excluir produto</button>@endif @endif</div></form>
<script id="product-data" type="application/json">{!! json_encode(['product'=>$editable,'stores'=>$stores,'mergedInto'=>$product['data']['mergedInto'] ?? null], JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT) !!}</script>
@endsection
