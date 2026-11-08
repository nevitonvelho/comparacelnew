<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Support\Admin\ModuleApi;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Cookie;

class DomainController extends Controller
{
    public function seoStart(Request $request, ModuleApi $api): RedirectResponse
    {
        $response = $api->raw($request, 'POST', '/api/admin/seo/oauth', []);
        abort_unless($response->successful(), 503, 'Não foi possível iniciar a autorização do Search Console.');
        $url = $response->json('url');
        abort_unless(is_string($url) && parse_url($url, PHP_URL_SCHEME) === 'https' && parse_url($url, PHP_URL_HOST) === 'accounts.google.com', 502);
        $redirect = redirect()->away($url);
        foreach ($response->toPsrResponse()->getHeader('Set-Cookie') as $cookie) {
            $redirect->headers->setCookie(Cookie::fromString($cookie));
        }

        return $redirect;
    }

    public function seoCallback(Request $request, ModuleApi $api): RedirectResponse
    {
        $response = $api->raw($request, 'GET', '/api/admin/seo/oauth/callback?'.http_build_query($request->only(['code', 'state', 'error'])));
        $url = $response->header('Location');
        parse_str(parse_url($url ?? '', PHP_URL_QUERY) ?? '', $parameters);
        $status = $parameters['search-console'] ?? 'failed';
        $result = redirect()->away(rtrim(config('admin.management_url'), '/').'/painel/seo?search-console='.urlencode($status));
        $result->headers->clearCookie('comparacel_search_oauth', '/api/admin/seo/oauth', null, true, true, 'lax');

        return $result->header('Referrer-Policy', 'no-referrer');
    }
}
