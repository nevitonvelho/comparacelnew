<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\Admin\CatalogRepository;
use App\Support\DocumentStore;
use GuzzleHttp\Client;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\GoogleProvider;
use Tests\TestCase;

class AdminMvcTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('comparacel_local_test', config('database.connections.mysql.database'));
        config(['session.cookie' => 'comparacel_backend_session', 'admin.service_token' => str_repeat('s', 48), 'admin.service_url' => 'http://127.0.0.1:3011', 'admin.enabled' => true, 'admin.emails' => ['owner@example.test'], 'admin.frontend_url' => 'https://comparacel.com.br']);
        DB::table('firebase_imports')->insert(['id' => '11111111-1111-1111-1111-111111111111', 'checksum' => str_repeat('b', 64), 'source_project' => 'test', 'manifest' => '{}', 'created_at' => now()]);
        Http::preventStrayRequests();
    }

    public function beforeRefreshingDatabase(): void
    {
        $this->assertSame('comparacel_local_test', config('database.connections.mysql.database'));
    }

    private function user(array $attributes = []): User
    {
        return User::factory()->create(array_merge(['firebase_uid' => 'native-admin', 'email' => 'owner@example.test', 'email_verified_at' => now(), 'google_subject' => 'google-native-admin'], $attributes));
    }

    private function document(string $path, array $data): void
    {
        app(DocumentStore::class)->commit([['path' => $path, 'operation' => 'set', 'data' => $data]], []);
    }

    public function test_dashboard_ranks_visits_and_renders_metrics_without_integration_requests(): void
    {
        $this->document('products/phone', ['name' => 'Celular mais visitado', 'imageUrl' => 'https://images.example.test/phone.webp', 'isActive' => true, 'bestPriceCents' => 10000, 'offers' => [['is_available' => true]]]);
        $this->document('products/tablet', ['name' => 'Tablet de teste', 'isActive' => false]);
        $this->document('products/archived', ['name' => 'Ficha arquivada', 'isActive' => false, 'mergedInto' => 'phone']);
        $this->document('pageStats/product:phone', ['views' => 120]);
        $this->document('pageStats/product:tablet', ['views' => 30]);
        $this->document('pageStats/product:archived', ['views' => 1000]);
        $this->document('pageStats/product:deleted', ['views' => 20]);
        $this->document('pageStats/comparison:phone-vs-tablet', ['views' => 45]);
        $user = $this->user();
        $this->actingAs($user)->get('/painel')->assertOk()->assertSee('Produtos mais visitados')->assertSee('Usuários cadastrados')->assertSee('Celular mais visitado')->assertSee('120')->assertSee('1.170')->assertSee('45')->assertDontSee('Ficha arquivada')->assertDontSee('Carregando métricas')->assertSee('/painel/assets/logo-2026.png', false);
        $stats = app(CatalogRepository::class)->dashboard(true);
        $this->assertSame(2, $stats['total']);
        $this->assertSame(1, $stats['users']);
        $this->assertSame(1, $stats['noImage']);
        $this->assertSame(1, $stats['noPrice']);
        $this->assertSame(['phone', 'tablet'], array_column($stats['ranking'], 'id'));
        Http::assertNothingSent();
    }

    public function test_product_images_have_safe_urls_and_staff_cannot_see_user_counts(): void
    {
        $this->document('products/phone', ['name' => 'Celular', 'imageUrl' => '/catalog/phone.webp']);
        $this->actingAs($this->user())->get('/painel/produtos')->assertOk()->assertSee('https://comparacel.com.br/catalog/phone.webp', false)->assertSee('product-thumb');
        $catalog = app(CatalogRepository::class);
        $this->assertSame('', $catalog->imageUrl('javascript:alert(1)'));
        $this->assertSame('', $catalog->imageUrl('//other.example/image.webp'));
        $this->document('adminUserAccess/native-admin', ['role' => 'employee', 'permissions' => ['products.view']]);
        config(['admin.emails' => []]);
        $this->get('/painel')->assertOk()->assertDontSee('Usuários cadastrados')->assertDontSee('<span>Contas habilitadas</span>', false);
        $this->get('/painel/assets/logo.webp')->assertOk()->assertHeader('Content-Type', 'image/webp');
    }

    public function test_guests_receive_server_rendered_login_without_catalogue_or_react(): void
    {
        $this->get('/painel')->assertRedirect('/painel/entrar');
        $this->get('/painel/entrar')->assertOk()->assertSee('Entrar com Google')->assertDontSee('Verificando acesso')->assertDontSee('_next')->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Robots-Tag', 'noindex, nofollow');
        config(['admin.enabled' => false]);
        $this->get('/painel')->assertNotFound();
        $this->get('/painel/entrar')->assertNotFound();
    }

    public function test_unverified_disabled_and_non_google_accounts_cannot_use_allowlisted_email(): void
    {
        $user = $this->user(['email_verified_at' => null]);
        $this->actingAs($user)->get('/painel')->assertForbidden();
        $user->forceFill(['email_verified_at' => now(), 'disabled' => true])->save();
        $this->get('/painel')->assertForbidden();
        $user->forceFill(['disabled' => false, 'google_subject' => null])->save();
        $this->get('/painel')->assertForbidden();
    }

    public function test_verified_owner_sees_native_dashboard_and_paginated_catalogue(): void
    {
        for ($index = 0; $index < 27; $index++) {
            $this->document('products/phone-'.$index, ['name' => sprintf('Phone %02d', $index), 'categorySlug' => 'celulares', 'isActive' => true, 'offers' => []]);
        }
        $this->actingAs($this->user())->get('/painel')->assertOk()->assertSee('27')->assertDontSee('_next');
        $this->get('/painel/produtos')->assertOk()->assertSee('Phone 24')->assertDontSee('Phone 25')->assertSee('Próxima');
        $this->get('/painel/produtos?page=2')->assertOk()->assertSee('Phone 26')->assertDontSee('Phone 00');
        $this->get('/painel/produtos?q=Phone+26')->assertOk()->assertSee('Phone 26')->assertDontSee('Phone 00');
    }

    public function test_employee_permission_is_checked_on_each_write(): void
    {
        $this->document('adminUserAccess/native-admin', ['role' => 'employee', 'permissions' => ['products.view']]);
        $this->actingAs($this->user(['email' => 'employee@example.test']))->get('/painel/produtos')->assertOk();
        $this->put('/painel/produtos/phone', [])->assertForbidden();
        $this->document('adminUserAccess/native-admin', ['role' => 'user', 'permissions' => []]);
        $this->get('/painel/produtos')->assertForbidden();
        Http::assertNothingSent();
    }

    public function test_native_edit_preserves_offers_and_specs_and_uses_existing_validated_save_service(): void
    {
        $this->document('products/phone', ['name' => 'Phone', 'brandId' => 'brand', 'categorySlug' => 'celulares', 'adminRevision' => 4, 'isActive' => true, 'overallScore' => 7, 'imageUrl' => '', 'specs' => [['keySlug' => 'ram', 'name' => 'RAM', 'group' => 'Memória', 'type' => 'number', 'value_number' => 8, 'unit' => 'GB']], 'offers' => [['id' => 'amazon-1', 'storeId' => 'amazon', 'url' => 'https://amazon.com.br/dp/B000000001?tag=original', 'priceCents' => 12345, 'is_available' => true, 'external_id' => 'B000000001']]]);
        $product = app(CatalogRepository::class)->find('phone');
        Http::fake(['http://127.0.0.1:3011/api/admin/products/phone' => Http::response(['product' => ['id' => 'phone']], 200)]);
        $this->actingAs($this->user())->withHeader('Cookie', 'comparacel_backend_session=encrypted-session; other=private')->put('/painel/produtos/phone', ['version' => $product['version'], 'revision' => 4, 'name' => 'Phone atualizado', 'description' => 'Descrição', 'brandId' => 'brand', 'category' => 'celulares', 'imageUrl' => '', 'overallScore' => 7, 'metaTitle' => '', 'metaDescription' => '', 'isActive' => 1])->assertRedirect('/painel/produtos/phone');
        Http::assertSent(fn ($request) => $request->method() === 'PATCH' && $request['name'] === 'Phone atualizado' && $request['offers'][0]['price'] === 123.45 && str_contains($request['offers'][0]['url'], 'tag=original') && $request['specs'][0]['value'] === '8' && $request->header('Cookie') === ['comparacel_backend_session=encrypted-session']);
    }

    public function test_stale_editor_cannot_overwrite_a_product_updated_by_automation(): void
    {
        $this->document('products/phone', ['name' => 'Phone', 'adminRevision' => 4]);
        $product = app(CatalogRepository::class)->find('phone');
        $this->document('products/phone', ['name' => 'Phone', 'adminRevision' => 5]);
        $this->actingAs($this->user())->put('/painel/produtos/phone', ['version' => $product['version'], 'revision' => 4, 'name' => 'Phone', 'brandId' => 'brand', 'category' => 'celulares', 'overallScore' => 7, 'isActive' => 0])->assertConflict();
        Http::assertNothingSent();
    }

    public function test_login_callback_uses_nonce_and_preserves_public_popup_contract(): void
    {
        $this->get('/api/auth/google/callback?error=access_denied')->assertOk()->assertSee('comparacel-google-login')->assertSee('Não foi possível entrar.')->assertHeader('X-Frame-Options', 'DENY');
    }

    public function test_native_google_round_trip_preserves_pkce_and_returns_to_panel(): void
    {
        config(['services.google' => ['client_id' => 'test-client', 'client_secret' => 'test-secret', 'redirect' => 'https://comparacel.com.br/api/auth/google/callback']]);
        $queue = new MockHandler([
            new Response(200, [], json_encode(['access_token' => 'token', 'expires_in' => 3600])),
            new Response(200, [], json_encode(['sub' => 'native-google-subject', 'email' => 'owner@example.test', 'email_verified' => true, 'name' => 'Owner'])),
        ]);
        Socialite::shouldReceive('driver')->with('google')->andReturnUsing(fn () => (new GoogleProvider(app('request'), 'test-client', 'test-secret', 'https://comparacel.com.br/api/auth/google/callback'))->setHttpClient(new Client(['handler' => $queue])));
        $response = $this->get('https://comparacel.com.br/painel/google')->assertRedirect();
        parse_str(parse_url($response->headers->get('Location'), PHP_URL_QUERY), $parameters);
        $this->assertSame('S256', $parameters['code_challenge_method']);
        $this->assertNotEmpty($parameters['state']);
        $this->get('/api/auth/google/callback?code=valid&state='.$parameters['state'])->assertOk()->assertSee('Login concluído.')->assertSee('/painel');
        $this->assertAuthenticated();
        $this->get('/painel')->assertOk();
        $this->get('/api/auth/google/callback?code=valid&state='.$parameters['state'])->assertSee('Não foi possível entrar.');
    }

    public function test_native_forms_reject_missing_csrf_token(): void
    {
        $this->actingAs($this->user());
        $this->app->detectEnvironment(fn () => 'local');
        $this->post('/painel/sair')->assertStatus(419);
        Http::assertNothingSent();
    }
}
