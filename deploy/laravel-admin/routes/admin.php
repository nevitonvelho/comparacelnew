<?php

use App\Http\Controllers\Admin\CatalogMatchReviewController;
use App\Http\Controllers\Admin\DashboardController;
use App\Http\Controllers\Admin\DomainController;
use App\Http\Controllers\Admin\ModuleController;
use App\Http\Controllers\Admin\ProductController;
use App\Http\Controllers\Admin\ServiceController;
use App\Http\Controllers\Admin\SessionController;
use App\Http\Middleware\AdminAccess;
use Illuminate\Support\Facades\Route;

Route::prefix('painel')->name('admin.')->group(function (): void {
    Route::get('/entrar', [SessionController::class, 'login'])->name('login');
    Route::get('/google', [SessionController::class, 'redirect'])->middleware('throttle:20,1')->name('google');
    Route::post('/sair', [SessionController::class, 'logout'])->middleware(AdminAccess::class)->name('logout');
    Route::get('/', DashboardController::class)->middleware(AdminAccess::class)->name('dashboard');
    Route::get('/produtos', [ProductController::class, 'index'])->middleware(AdminAccess::class.':products.view')->name('products');
    Route::get('/produtos/novo', [ProductController::class, 'create'])->middleware(AdminAccess::class.':products.create')->name('products.create');
    Route::get('/retorno', [SessionController::class, 'handoff'])->middleware('throttle:20,1')->name('handoff');
    Route::get('/seo/conectar', [DomainController::class, 'seoStart'])->middleware(AdminAccess::class.':users.manage')->name('seo.connect');
    Route::match(['GET', 'POST', 'PATCH', 'PUT', 'DELETE'], '/servicos/{path}', ServiceController::class)->where('path', '[a-z0-9/-]+')->middleware(AdminAccess::class)->name('service');
    Route::get('/assets/inter.woff2', fn () => response()->file(resource_path('admin/InterVariable.woff2'), ['Content-Type' => 'font/woff2', 'Cache-Control' => 'public, max-age=86400']))->name('font');
    Route::get('/assets/logo.webp', fn () => response()->file(resource_path('admin/logo.webp'), ['Content-Type' => 'image/webp', 'Cache-Control' => 'public, max-age=86400']))->name('logo');
    Route::get('/assets/logo-2026.png', fn () => response()->file(resource_path('admin/logo-2026.png'), ['Content-Type' => 'image/png', 'Cache-Control' => 'public, max-age=86400']))->name('brand-logo');
    Route::get('/assets/brand-icon.svg', fn () => response()->file(resource_path('admin/brand-icon.svg'), ['Content-Type' => 'image/svg+xml', 'Cache-Control' => 'public, max-age=86400']))->name('brand-icon');
    Route::get('/assets/admin.js', fn () => response()->file(resource_path('admin/admin.js'), ['Content-Type' => 'application/javascript', 'Cache-Control' => 'no-store']))->middleware(AdminAccess::class)->name('script');
    Route::get('/assets/blog-editor/{asset}.js', function (string $asset) {
        return response()->file(resource_path('admin/vendor/'.$asset.'.js'), ['Content-Type' => 'application/javascript', 'Cache-Control' => 'no-store']);
    })->where('asset', 'editorjs|header|list|quote')->middleware(AdminAccess::class.':blog.manage')->name('blog.asset');
    Route::get('/stories/novo', [ModuleController::class, 'createStory'])->middleware(AdminAccess::class.':blog.manage')->name('stories.create');
    Route::get('/stories/{slug}/editar', [ModuleController::class, 'editStory'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*')->middleware(AdminAccess::class.':blog.manage')->name('stories.edit');
    Route::get('/blog/novo', [ModuleController::class, 'createBlog'])->middleware(AdminAccess::class.':blog.manage')->name('blog.create');
    Route::get('/blog/{slug}/editar', [ModuleController::class, 'editBlog'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*')->middleware(AdminAccess::class.':blog.manage')->name('blog.edit');
    Route::post('/correspondencias/{id}/aprovar', CatalogMatchReviewController::class)->where('id', '[a-f0-9]{64}')->middleware(AdminAccess::class.':import.manage')->name('matching.approve');
    Route::get('/precos-dados', [ProductController::class, 'prices'])->middleware(AdminAccess::class.':products.view');
    Route::get('/referencias', [ProductController::class, 'references'])->middleware(AdminAccess::class)->name('references');
    Route::get('/produto-dados/{id}', [ProductController::class, 'data'])->middleware(AdminAccess::class.':products.view')->name('product.data');
    Route::get('/modulos/produtos', [ProductController::class, 'lookup'])->middleware(AdminAccess::class.':products.view')->name('lookup');
    Route::get('/{module}', [ModuleController::class, 'show'])->where('module', implode('|', array_keys(ModuleController::MODULES)))->middleware(AdminAccess::class)->name('module');
    Route::get('/produtos/{id}', [ProductController::class, 'edit'])->middleware(AdminAccess::class.':products.view')->name('products.edit');
    Route::put('/produtos/{id}', [ProductController::class, 'update'])->middleware(AdminAccess::class.':products.edit')->name('products.update');
});

Route::get('/api/auth/google/callback', [SessionController::class, 'callback'])->middleware('throttle:20,1');

Route::get('/api/admin/seo/oauth/callback', [DomainController::class, 'seoCallback'])->middleware('throttle:20,1');
Route::get('/', fn () => redirect()->route('admin.dashboard'))->domain(parse_url(config('admin.management_url'), PHP_URL_HOST));
