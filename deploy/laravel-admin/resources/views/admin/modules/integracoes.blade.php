@extends('admin.layout')
@section('title', $title)
@section('content')
<h1>{{ $title }}</h1>
<section class="card"><h2>Busca e união de produtos</h2><p>Produtos similares servem para comparação. A união exige identidade comprovada e preserva ofertas, histórico e URLs.</p><p id="search-state" class="loading">Conferindo índice…</p>@if(request()->attributes->get('adminAccess')['role']==='administrator')<div class="actions"><button data-search-action="sync">Sincronizar alterações</button><button data-search-action="rebuild">Recriar índice de busca</button></div>@endif
<h2>Análise em lote</h2><p>A análise percorre o catálogo em lotes de 10 e salva o progresso neste navegador.</p><div class="actions"><button id="search-batch-start" class="primary">Iniciar ou continuar análise</button><button id="search-batch-pause">Pausar</button><button id="search-batch-reset">Reiniciar análise</button></div><progress id="search-progress" value="0" max="1"></progress><p id="search-progress-text"></p><label>Exibir<select id="search-relation"><option value="same">Possíveis duplicidades</option><option value="similar">Similares para comparar</option><option value="all">Todos os pares</option></select></label><div id="search-pairs"></div><button id="search-more" hidden>Mostrar mais pares</button>
<h2>Analisar um produto</h2><div class="actions"><input id="search-product-term" placeholder="Nome do produto"><button id="search-product-find">Buscar no catálogo</button></div><select id="search-product-select" aria-label="Produto para analisar"></select><button id="search-candidates">Encontrar fichas relacionadas</button><div id="search-candidates-list"></div></section>
<section id="merge-card" class="card" hidden><h2>Conferir união</h2><div id="merge-preview"></div><label><input id="merge-confirmed" type="checkbox"> Conferi modelo, capacidade, cor, voltagem e divergências. São o mesmo produto.</label><button id="merge-submit" class="primary">Unir fichas conferidas</button></section><section class="card"><a class="button" href="{{ route('admin.module','awin') }}">Lojas, afiliados e catálogos Awin →</a></section>
@if($matchReviews)
<section class="card"><h2>Ofertas pendentes de correspondência</h2><p>Os pontos resumem evidências técnicas. Não representam porcentagem de confiança.</p>
@forelse($matchReviews as $review)
<article class="result"><h3>{{ $review['capture']['name'] }}</h3><p>{{ $review['capture']['source'] }} · {{ $review['capture']['external_id'] }} · {{ $review['decision']['score'] }} pontos</p>
@foreach(array_merge($review['decision']['reasons'], $review['decision']['conflicts']) as $reason)<p>{{ $reason }}</p>@endforeach
@if($review['decision']['unknown'])<p>Dados desconhecidos: {{ implode(', ', $review['decision']['unknown']) }}</p>@endif
@if(in_array('import.manage', request()->attributes->get('adminAccess')['permissions'], true) && $review['decision']['candidates'])
<form method="post" action="{{ route('admin.matching.approve', $review['id']) }}">@csrf
<label>Produto existente<select name="product_id" required>@foreach($review['decision']['candidates'] as $candidate)<option value="{{ $candidate['product_id'] }}">{{ $candidate['name'] ?? $candidate['product_id'] }} · {{ $candidate['score'] }} pontos</option>@endforeach</select></label>
<label><input type="checkbox" name="confirmed" value="1" required> Conferi fabricante, modelo, cor, capacidade e voltagem. É o mesmo produto.</label><button class="primary">Confirmar correspondência</button></form>
@endif</article>
@empty<p>Nenhuma oferta pendente.</p>@endforelse
{{ $matchReviews->links() }}</section>
@endif
@endsection
