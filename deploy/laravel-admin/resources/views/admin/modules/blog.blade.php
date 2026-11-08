@extends('admin.layout')
@section('title', $title)
@section('content')
<div class="blog-list-heading"><div><h1>{{ $title }}</h1><p class="muted">Organize seus artigos, acompanhe as publicações e revise os próximos conteúdos.</p></div><a id="blog-new" aria-label="Novo artigo" class="button primary" href="{{ route('admin.blog.create') }}">+ Novo artigo</a></div>
<div id="blog-summary" class="blog-summary" aria-label="Resumo dos artigos"></div>
<section class="card blog-library"><div class="blog-list-filters"><label>Buscar artigo<input id="blog-filter" placeholder="Título, categoria ou URL" type="search"></label><label>Situação<select id="blog-status-filter" aria-label="Situação"><option value="all">Todos os artigos</option><option value="published">Publicados</option><option value="draft">Rascunhos</option><option value="scheduled">Agendados</option></select></label><label>Ordenar por<select id="blog-sort" aria-label="Ordenar por"><option value="recent">Mais recentes</option><option value="oldest">Mais antigos</option><option value="title">Título (A–Z)</option></select></label><button id="blog-reload" type="button">Recarregar artigos</button></div><p id="blog-list-count" class="muted" role="status"></p><div id="blog-list" aria-busy="true">Carregando artigos…</div><nav id="blog-pagination" class="blog-pagination" aria-label="Páginas de artigos"></nav></section>
@endsection
