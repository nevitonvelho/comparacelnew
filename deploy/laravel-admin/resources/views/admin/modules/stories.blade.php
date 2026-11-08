@extends('admin.layout')
@section('title', $title)
@section('content')
<div class="blog-list-heading"><div><h1>Web Stories</h1><p class="muted">Transforme seus guias em histórias visuais para celular.</p></div><a class="button primary" href="{{ route('admin.stories.create') }}">Novo Web Story</a></div>
<section class="card"><div class="actions"><button id="stories-reload" type="button">Recarregar stories</button><a class="button" href="{{ config('admin.frontend_url') }}/stories" target="_blank" rel="noopener">Ver no site ↗</a></div><p id="stories-list-status" role="status">Carregando stories…</p><div id="stories-list"></div></section>
@endsection
