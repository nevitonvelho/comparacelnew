@extends('admin.layout')
@section('title', $title)
@section('content')
<h1>{{ $title }}</h1>
<section class="card"><h2>Importador e atualização automática</h2><p>A extensão continua conectada à API do site e mantém as filas de atualização, afiliados e ficha técnica.</p><a class="button primary" href="{{ config('admin.frontend_url') }}/extensions/comparacel-collector.zip">Baixar extensão atual</a><p>Descompacte o arquivo e carregue a pasta da extensão em chrome://extensions, com o modo do desenvolvedor ativado.</p><div class="actions"><button id="extension-create">Gerar chave de conexão</button><button id="extension-revoke" class="danger">Revogar chave</button></div><div id="extension-key" hidden><label>Chave (copie para a extensão)<input readonly id="extension-token" autocomplete="off"></label><button type="button" data-copy="extension-token">Copiar chave</button><p id="extension-expiry"></p></div><p class="muted">A chave vale por 30 dias. Gerar outra substitui a anterior. As permissões da conta são verificadas em cada importação.</p></section>
@endsection
