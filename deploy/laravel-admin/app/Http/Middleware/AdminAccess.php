<?php

namespace App\Http\Middleware;

use App\Support\Admin\AdminAccess as Access;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdminAccess
{
    public function handle(Request $request, Closure $next, ?string $permission = null): Response
    {
        abort_unless(config('admin.enabled'), 404);
        if (! $request->user()) {
            if ($request->expectsJson()) {
                return response()->json(['error' => 'Sua sessão expirou. Entre com Google novamente.'], 401);
            }

            return redirect()->route('admin.login');
        }
        $access = app(Access::class)->resolve($request->user());
        abort_if($access['role'] === 'user' || ($permission && ! app(Access::class)->allows($access, $permission)), 403, 'Sua conta não tem permissão para este módulo.');
        $request->attributes->set('adminAccess', $access);

        return $next($request);
    }
}
