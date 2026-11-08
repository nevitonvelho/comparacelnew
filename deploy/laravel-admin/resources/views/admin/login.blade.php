@extends('admin.layout')
@section('title', 'Entrar')
@section('content')
<section class="card login-card"><p class="eyebrow">CENTRAL DE GESTÃO COMPARACEL</p><h1>Acesse seu painel</h1><p class="login-description">Produtos, ofertas e conteúdo em um só lugar.</p><p class="muted">Entre com sua conta Google autorizada para gerenciar o site.</p><a class="button primary login-action" href="{{ route('admin.google') }}">Entrar com Google @include('admin.icon',['name'=>'arrow'])</a><p class="login-signature">Compare antes. Escolha melhor.</p></section>
@endsection
