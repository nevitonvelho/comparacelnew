<?php

use App\Http\Middleware\AdminResponseHeaders;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->append(AdminResponseHeaders::class);
        $middleware->encryptCookies(except: ['comparacel_search_oauth']);
        $middleware->convertEmptyStringsToNull(except: [fn (Request $request): bool => $request->is('painel/servicos/*')]);
        $middleware->trimStrings(except: [fn (Request $request): bool => $request->is('painel/servicos/*')]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
