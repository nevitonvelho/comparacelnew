<?php

use App\Http\Controllers\GoogleOAuthController;
use App\Http\Controllers\GoogleSessionController;
use App\Http\Controllers\InternalAuthController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return response()->json(['service' => 'Comparacel API', 'status' => 'ok']);
});

Route::get('/auth/session', [GoogleSessionController::class, 'state'])->name('auth.session');
Route::get('/auth/identity', [InternalAuthController::class, 'session'])->name('auth.identity');
Route::get('/auth/google/redirect', [GoogleOAuthController::class, 'redirect'])->middleware('throttle:20,1')->name('auth.google.redirect');
Route::get('/auth/google/callback', [GoogleOAuthController::class, 'callback'])->middleware('throttle:20,1')->name('auth.google.callback');
Route::post('/auth/google', [GoogleSessionController::class, 'login'])->middleware('throttle:20,1')->name('auth.google');
Route::delete('/auth/session', [GoogleSessionController::class, 'logout'])->name('auth.logout');

require __DIR__.'/admin.php';
