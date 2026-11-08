<?php

namespace App\Support\Admin;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;

/** Authenticated access to the isolated catalogue and integration service. */
class ModuleApi
{
    public function allowed(string $path): bool
    {
        return (bool) preg_match('#^/api/admin/(?:products(?:/[a-z0-9-]+(?:/(?:status|price))?)?|categories|references|dashboard|users|extension|upload|catalog-search|awin(?:/feed)?|stories(?:/(?:generate|poster))?|blog(?:/(?:generate|image|products))?|seo(?:/(?:page|generate|audit|optimize|oauth(?:/callback)?))?|import)$#', parse_url($path, PHP_URL_PATH) ?? '');
    }

    public function raw(Request $request, string $method, string $path, ?array $data = null, ?array $upload = null): Response
    {
        abort_unless($this->allowed($path), 404);
        $url = rtrim(config('admin.service_url', 'http://127.0.0.1:3011'), '/');
        abort_unless(parse_url($url, PHP_URL_HOST) === '127.0.0.1' && parse_url($url, PHP_URL_SCHEME) === 'http', 503);
        $token = config('admin.service_token', '');
        abort_unless(is_string($token) && strlen($token) >= 40, 503, 'Serviço administrativo não configurado.');
        $cookies = [];
        foreach (explode(';', $request->headers->get('Cookie', '')) as $part) {
            [$name, $value] = array_pad(explode('=', trim($part), 2), 2, '');
            if (in_array($name, [config('session.cookie'), 'comparacel_search_oauth'], true)) {
                $cookies[] = $name.'='.$value;
            }
        }
        $client = Http::acceptJson()->withHeaders(['X-Admin-Service' => 'Bearer '.$token, 'Cookie' => implode('; ', $cookies)])->connectTimeout(5)->timeout(220)->withoutRedirecting();
        if ($upload) {
            $client = $client->attach('image', fopen($upload['path'], 'r'), $upload['name'], ['Content-Type' => $upload['mime']]);
        }
        try {
            return $client->send($method, $url.$path, $upload ? [] : ($data === null ? [] : ['json' => $data]));
        } catch (ConnectionException) {
            throw ValidationException::withMessages(['operation' => 'O serviço está indisponível. Aguarde e tente novamente; não foi possível confirmar a gravação.']);
        }
    }

    public function call(Request $request, string $method, string $path, ?array $data = null): array
    {
        $response = $this->raw($request, $method, $path, $data);
        if (! $response->successful()) {
            throw ValidationException::withMessages(['operation' => $response->json('error') ?: 'Não foi possível concluir a operação.']);
        }
        abort_unless(is_array($response->json()), 502);

        return $response->json();
    }
}
