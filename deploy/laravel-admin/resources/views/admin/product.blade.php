@extends('admin.layout')
@section('title', 'Editar produto')
@section('content')
@php($data=$product['data'])
<h1>Editar produto</h1><a href="{{ route('admin.products') }}">← Produtos</a>
<form method="post" action="{{ route('admin.products.update',$product['id']) }}" class="card">@csrf @method('PUT')
<input type="hidden" name="version" value="{{ old('version',$product['version']) }}"><input type="hidden" name="revision" value="{{ old('revision',$data['adminRevision'] ?? 0) }}">
<label for="name">Nome</label><input id="name" name="name" value="{{ old('name',$data['name'] ?? '') }}" required maxlength="500">
<label for="description">Descrição</label><textarea id="description" name="description">{{ old('description',$data['description'] ?? '') }}</textarea>
<div class="pair"><div><label for="brand">Marca</label><select id="brand" name="brandId" required>@foreach($brands as $brand)<option value="{{ $brand['id'] }}" @selected(old('brandId',$data['brandId'] ?? '')===$brand['id'])>{{ $brand['name'] ?? $brand['id'] }}</option>@endforeach</select></div><div><label for="category">Categoria</label><select id="category" name="category" required>@foreach($categories as $category)<option value="{{ $category['slug'] ?? $category['id'] }}" @selected(old('category',$data['categorySlug'] ?? '')===($category['slug'] ?? $category['id']))>{{ $category['name'] ?? $category['id'] }}</option>@endforeach</select></div></div>
<label for="image">Imagem (URL)</label><input id="image" name="imageUrl" type="url" value="{{ old('imageUrl',$data['imageUrl'] ?? '') }}">
<label for="score">Índice ComparaCel</label><input id="score" name="overallScore" type="number" min="0" max="10" step="0.1" value="{{ old('overallScore',$data['overallScore'] ?? $data['overall_score'] ?? 0) }}">
<label for="metaTitle">Título SEO</label><input id="metaTitle" name="metaTitle" value="{{ old('metaTitle',$data['meta_title'] ?? '') }}">
<label for="metaDescription">Descrição SEO</label><textarea id="metaDescription" name="metaDescription">{{ old('metaDescription',$data['meta_description'] ?? '') }}</textarea>
<input type="hidden" name="isActive" value="0"><label><input type="checkbox" name="isActive" value="1" @checked(old('isActive',$data['isActive'] ?? $data['is_active'] ?? false))> Publicado</label>
@if(!empty($data['mergedInto']))<p class="notice error">Esta ficha foi unida a outra e não pode ser alterada.</p>@elseif(in_array('products.edit',request()->attributes->get('adminAccess')['permissions'] ?? [],true))<footer><button class="primary">Salvar alterações</button></footer>@endif
</form><section class="card"><h2>Ofertas cadastradas</h2>@forelse($data['offers'] ?? [] as $offer)<p><strong>{{ $offer['storeName'] ?? $offer['storeId'] ?? 'Loja' }}</strong> · {{ isset($offer['priceCents']) ? 'R$ '.number_format($offer['priceCents']/100,2,',','.') : 'Sem preço' }} · {{ ($offer['is_available'] ?? false) ? 'Disponível' : 'Indisponível' }}</p>@empty<p>Nenhuma oferta cadastrada.</p>@endforelse</section><section class="card"><h2>Ficha técnica</h2><table>@foreach($data['specs'] ?? [] as $spec)<tr><th>{{ $spec['name'] ?? $spec['keySlug'] ?? '' }}</th><td>{{ $spec['display'] ?? $spec['value_text'] ?? '' }}</td></tr>@endforeach</table></section>
@endsection
