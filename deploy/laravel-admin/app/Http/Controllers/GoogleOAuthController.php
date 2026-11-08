<?php

namespace App\Http\Controllers;

use App\Support\Auth\GoogleAccountLinker;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\GoogleProvider;
use Laravel\Socialite\Two\InvalidStateException;

class GoogleOAuthController extends Controller
{
    private function provider(): GoogleProvider
    {
        return Socialite::driver('google')->enablePKCE();
    }

    public function redirect(Request $request): JsonResponse
    {
        abort_unless(config('services.google.client_id') && config('services.google.client_secret') && config('services.google.redirect'), 503, 'Login Google não configurado.');
        $request->session()->forget(['admin_mvc_login', 'admin_mvc_handoff']);
        $request->session()->regenerate();
        $request->session()->put('google_login_started_at', time());

        return response()->json(['url' => $this->provider()->with(['prompt' => 'select_account'])->redirect()->getTargetUrl()])->header('Cache-Control', 'no-store, private');
    }

    public function callback(Request $request, GoogleAccountLinker $linker): JsonResponse
    {
        $started = $request->session()->pull('google_login_started_at');
        abort_unless(is_int($started) && time() - $started >= 0 && time() - $started <= 600, 401, 'Login expirado.');
        if ($request->has('error')) {
            $request->session()->forget(['state', 'code_verifier']);

            return response()->json(['error' => 'O login foi cancelado.'], 401)->header('Cache-Control', 'no-store, private');
        }
        try {
            $user = $linker->resolve($this->provider()->user());
        } catch (InvalidStateException) {
            return response()->json(['error' => 'Login inválido ou expirado. Tente novamente.'], 401)->header('Cache-Control', 'no-store, private');
        } catch (UniqueConstraintViolationException) {
            return response()->json(['error' => 'Não foi possível vincular esta conta.'], 409)->header('Cache-Control', 'no-store, private');
        }
        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return response()->json(['user' => [
            'uid' => $user->firebase_uid, 'displayName' => $user->name,
            'email' => $user->email, 'photoURL' => $user->photo_url,
        ]])->header('Cache-Control', 'no-store, private');
    }
}
