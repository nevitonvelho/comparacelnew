@extends('admin.layout')
@section('title', $title)
@section('content')
<h1>{{ $title }}</h1>
<section class="card"><h2>Alterações recentes</h2><div id="audit-list" class="loading">Carregando atividade…</div></section>
@endsection
