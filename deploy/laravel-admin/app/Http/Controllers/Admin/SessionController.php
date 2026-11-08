<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Controllers\GoogleOAuthController;
use App\Support\Admin\LoginHandoff;
use App\Support\Auth\GoogleAccountLinker;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\View\View;

class SessionController extends Controller
{
    public function login(Request $request): View|RedirectResponse
    {
        abort_unless(config('admin.enabled'), 404);

        return $request->user() ? redirect()->route('admin.dashboard') : view('admin.login');
    }

    public function redirect(Request $request, GoogleOAuthController $google): RedirectResponse
    {
        abort_unless(config('admin.enabled'), 404);
        $main = rtrim(config('admin.frontend_url'), '/');
        if ($request->getHost() !== parse_url($main, PHP_URL_HOST)) {
            $nonce = bin2hex(random_bytes(32));
            $request->session()->put('admin_browser_nonce', $nonce);

            return redirect()->away($main.'/painel/google?handoff='.$nonce);
        }
        $handoff = $request->query('handoff', '');
        abort_unless($handoff === '' || (is_string($handoff) && preg_match('/^[a-f0-9]{64}$/', $handoff)), 422);
        $response = $google->redirect($request);
        $request->session()->put('admin_mvc_handoff', $handoff);
        $request->session()->put('admin_mvc_login', true);

        return redirect()->away($response->getData(true)['url']);
    }

    public function callback(Request $request, GoogleOAuthController $google, GoogleAccountLinker $linker, LoginHandoff $handoff): Response|RedirectResponse
    {
        $native = $request->session()->pull('admin_mvc_login', false) === true;
        try {
            $ok = $google->callback($request, $linker)->isSuccessful();
        } catch (\Throwable $error) {
            report($error);
            $ok = false;
        }
        $browserNonce = $request->session()->pull('admin_mvc_handoff', '');
        if ($ok && $native && $browserNonce !== '') {
            $ticket = $handoff->issue($request->user(), $browserNonce);

            return redirect()->away(rtrim(config('admin.management_url'), '/').'/painel/retorno?ticket='.$ticket)->header('Referrer-Policy', 'no-referrer');
        }
        $nonce = base64_encode(random_bytes(24));

        return response()->view('admin.callback', [
            'ok' => $ok, 'native' => $native, 'nonce' => $nonce,
            'origin' => rtrim(config('admin.frontend_url'), '/'),
        ])->withHeaders([
            'Cache-Control' => 'no-store, private',
            'X-Robots-Tag' => 'noindex, nofollow',
            'X-Frame-Options' => 'DENY',
            'Referrer-Policy' => 'no-referrer',
            'Content-Security-Policy' => "default-src 'none'; script-src 'nonce-{$nonce}'; base-uri 'none'; frame-ancestors 'none'",
        ]);
    }

    public function handoff(Request $request, LoginHandoff $handoff): RedirectResponse
    {
        abort_unless(config('admin.enabled'), 404);
        abort_unless($request->getHost() === parse_url(config('admin.management_url'), PHP_URL_HOST), 401);
        $nonce = $request->session()->pull('admin_browser_nonce', '');
        $user = $handoff->consume((string) $request->query('ticket', ''), $nonce);
        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return redirect()->route('admin.dashboard')->header('Referrer-Policy', 'no-referrer');
    }

    public function logout(Request $request): RedirectResponse
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('admin.login');
    }
}
