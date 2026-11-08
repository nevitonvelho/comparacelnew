<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Login · ComparaCel</title></head><body><p>{{ $ok ? 'Login concluído.' : 'Não foi possível entrar. Tente novamente.' }}</p><a href="{{ $origin }}/{{ $native ? 'painel' : '' }}">Continuar</a><script nonce="{{ $nonce }}">
const origin = {{ Illuminate\Support\Js::from($origin) }};
const ok = {{ Illuminate\Support\Js::from($ok) }};
if (window.opener) {
    window.opener.postMessage({type: 'comparacel-google-login', ok}, origin);
    window.close();
} else if (ok) {
    window.location.replace(origin + {{ Illuminate\Support\Js::from($native ? '/painel' : '/') }});
}
</script></body></html>
