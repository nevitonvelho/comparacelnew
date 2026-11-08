@extends('admin.layout')
@section('title', $title)
@section('content')
<h1>{{ $title }}</h1>
<section class="card"><h2>Cadastros existentes</h2><input id="reference-filter" placeholder="Filtrar por nome" aria-label="Filtrar cadastros"><div id="reference-list">@foreach($references as $item)<p class="result"><strong>{{ $item['name'] ?? $item['id'] }}</strong><br><small>{{ $item['slug'] ?? $item['id'] }}</small></p>@endforeach</div></section><form id="reference-create" class="card" data-kind="brands"><h2>Novo cadastro</h2><label>Nome<input name="name" maxlength="120" required></label><label>Identificador<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="140" required></label><label>Site (HTTPS)<input name="website" type="url"></label><button class="primary">Cadastrar</button></form>
@endsection
