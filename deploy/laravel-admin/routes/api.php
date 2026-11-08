<?php

use App\Http\Controllers\CatalogMatchController;
use App\Http\Controllers\DataController;
use App\Http\Controllers\InternalAuthController;
use Illuminate\Support\Facades\Route;

Route::post('/v1/internal/catalog-match', CatalogMatchController::class);
Route::post('/v1/internal/catalog-match-awin', [CatalogMatchController::class, 'awin']);
Route::post('/v1/internal/catalog-match-reviews', [CatalogMatchController::class, 'reviews']);
Route::post('/v1/internal/images', [DataController::class, 'imageMap']);
Route::post('/v1/internal/auth-users', [InternalAuthController::class, 'users']);
Route::post('/v1/internal/{action}', [DataController::class, 'internal'])->whereIn('action', ['get', 'query', 'count', 'commit', 'upload']);
Route::get('/v1/media/{hash}', [DataController::class, 'media'])->where('hash', '[a-f0-9]{64}');
