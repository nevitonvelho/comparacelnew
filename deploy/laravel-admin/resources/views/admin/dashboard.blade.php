@extends('admin.layout')
@section('title', 'Visão geral')
@section('content')
<div class="page-heading"><div><p class="eyebrow">PAINEL COMPARACEL</p><h1>Visão geral</h1><p class="muted">Acompanhe seu público, os produtos e a saúde do catálogo.</p></div><a class="button primary" href="{{ route('admin.products') }}">Gerenciar produtos @include('admin.icon',['name'=>'external'])</a></div>
<div class="stats dashboard-stats">
@foreach(['total'=>['Produtos cadastrados','Em todo o catálogo'],'active'=>['Produtos publicados','Disponíveis na vitrine'],'productViews'=>['Visitas aos produtos','Visualizações acumuladas'],'users'=>['Usuários cadastrados','Contas registradas no site']] as $key=>$item)
@if($stats[$key] !== null)<section class="card stat-card"><span class="muted">{{ $item[0] }}</span><strong class="number">{{ number_format($stats[$key],0,',','.') }}</strong><small>{{ $item[1] }}</small></section>@endif
@endforeach
</div>
<div class="dashboard-columns">
<section class="card ranking-card"><div class="section-heading"><div><h2>Produtos mais visitados</h2><p class="muted">Os 10 produtos com mais visualizações registradas.</p></div><span class="tag">Acumulado</span></div>
@if(count($stats['ranking']))<div class="overflow"><table class="ranking-table"><thead><tr><th>Posição / produto</th><th class="numeric">Visitas</th></tr></thead><tbody>
@foreach($stats['ranking'] as $product)<tr><td><div class="product-cell"><span class="rank">{{ $loop->iteration }}</span><span class="product-thumb @if(!$product['image']) is-missing @endif">@if($product['image'])<img src="{{ $product['image'] }}" alt="" loading="lazy" referrerpolicy="no-referrer">@endif<span class="image-fallback">Sem foto</span></span><div><a class="product-name" href="{{ route('admin.products.edit',$product['id']) }}">{{ $product['name'] }}</a><small>{{ $product['active'] ? 'Publicado' : 'Fora da vitrine' }}</small></div></div></td><td class="numeric"><strong>{{ number_format($product['views'],0,',','.') }}</strong><div class="visit-bar"><span style="width:{{ round($product['views']/max(1,$stats['ranking'][0]['views'])*100) }}%"></span></div></td></tr>@endforeach
</tbody></table></div>@else<div class="empty-state"><h3>As primeiras visitas vão aparecer aqui</h3><p>O ranking será preenchido com as visualizações registradas nas páginas dos produtos.</p></div>@endif
</section>
<div><section class="card"><div class="section-heading"><h2>Saúde do catálogo</h2><span class="status-dot">Ao vivo</span></div><div class="health-list">
@foreach(['offers'=>'Ofertas cadastradas','draft'=>'Fora da vitrine','noImage'=>'Produtos sem imagem','noPrice'=>'Produtos sem preço'] as $key=>$label)<div><span>{{ $label }}</span><strong>{{ number_format($stats[$key],0,',','.') }}</strong></div>@endforeach
</div><a class="text-link" href="{{ route('admin.products') }}">Conferir catálogo @include('admin.icon',['name'=>'arrow'])</a></section>
<section class="card"><h2>Público e comparações</h2><div class="health-list"><div><span>Visitas às comparações</span><strong>{{ number_format($stats['comparisonViews'],0,',','.') }}</strong></div>@if($stats['enabledUsers'] !== null)<div><span>Contas habilitadas</span><strong>{{ number_format($stats['enabledUsers'],0,',','.') }}</strong></div>@endif</div><p class="metric-note">Visitas são visualizações acumuladas, não visitantes únicos. Contas habilitadas são usuários com acesso permitido, não pessoas online.</p></section>
</div></div>
<section class="card"><div class="section-heading"><div><h2>Seu próximo passo</h2><p class="muted">Acesse as ferramentas de trabalho do catálogo.</p></div></div><div class="quick-links">
@foreach(['precos'=>['↻','Preços e ofertas','Confira preços e disponibilidade.'],'seo'=>['↗','SEO e desempenho','Acompanhe a presença nas buscas.'],'integracoes'=>['⇄','Similaridade','Encontre fichas relacionadas.'],'extensao'=>['⊞','Automação','Gerencie a conexão da extensão.']] as $module=>$item)
@if(app(\App\Support\Admin\AdminAccess::class)->allows(request()->attributes->get('adminAccess'),\App\Http\Controllers\Admin\ModuleController::MODULES[$module][1]))<a href="{{ route('admin.module',$module) }}"><span class="quick-icon">@include('admin.icon',['name'=>$module])</span><strong>{{ $item[1] }}</strong><small>{{ $item[2] }}</small></a>@endif
@endforeach
</div></section>
@endsection
