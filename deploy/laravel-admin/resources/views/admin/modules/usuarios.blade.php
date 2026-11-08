@extends('admin.layout')
@section('title', $title)
@section('content')
<h1>{{ $title }}</h1>
<section class="card"><p>Somente administradores podem alterar os acessos. Contas proprietárias são preservadas.</p><input id="user-filter" placeholder="Buscar nome ou e-mail" aria-label="Buscar usuário"><div id="user-list" class="loading">Carregando usuários…</div></section><form id="user-access" class="card" hidden><h2 id="user-name"></h2><label>Perfil<select name="role"><option value="user">Usuário</option><option value="employee">Funcionário</option><option value="administrator">Administrador</option></select></label><fieldset><legend>Permissões do funcionário</legend><div id="user-permissions"></div></fieldset><button class="primary">Salvar acesso</button></form>
@endsection
