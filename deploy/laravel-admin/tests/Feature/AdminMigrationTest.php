<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\Admin\LoginHandoff;
use App\Support\DocumentStore;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class AdminMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function beforeRefreshingDatabase(): void
    {
        $this->assertSame('comparacel_local_test', config('database.connections.mysql.database'));
    }

    protected function setUp(): void
    {
        parent::setUp();
        config(['admin.enabled' => true, 'admin.emails' => ['owner@example.test'], 'admin.frontend_url' => 'https://comparacel.com.br', 'admin.management_url' => 'https://gerencia.comparacel.com.br', 'admin.service_url' => 'http://127.0.0.1:3011', 'admin.service_token' => str_repeat('s', 48), 'session.cookie' => 'comparacel_backend_session']);
        DB::table('firebase_imports')->insert(['id' => '11111111-1111-1111-1111-111111111111', 'checksum' => str_repeat('b', 64), 'source_project' => 'test', 'manifest' => '{}', 'created_at' => now()]);
        Http::preventStrayRequests();
    }

    private function owner(): User
    {
        return User::factory()->create(['firebase_uid' => 'owner', 'email' => 'owner@example.test', 'email_verified_at' => now(), 'google_subject' => 'google-owner']);
    }

    public function test_every_module_is_rendered_by_laravel_and_has_no_legacy_panel_link(): void
    {
        $this->actingAs($this->owner());
        foreach (['precos', 'blog', 'seo', 'extensao', 'importar', 'integracoes', 'awin', 'categorias', 'marcas', 'lojas', 'atividade', 'usuarios'] as $module) {
            $this->get('/painel/'.$module)->assertOk()->assertDontSee('Ferramentas do catálogo ↗')->assertSee('/painel/assets/admin.js')->assertHeader('Cache-Control', 'no-store, private');
        }
        $this->get('/painel/produtos/novo')->assertOk()->assertSee('Adicionar especificação')->assertSee('Adicionar oferta');
        $this->get('/painel/assets/admin.js')->assertOk()->assertHeader('Content-Type', 'application/javascript');
        Http::assertNothingSent();
    }

    public function test_blog_list_create_and_edit_are_separate_and_assets_require_permission(): void
    {
        $this->actingAs($this->owner());
        $this->get('/painel/blog')->assertOk()->assertSee('id="blog-list"', false)->assertDontSee('id="blog-form"', false)->assertSee('/painel/blog/novo');
        foreach (['/painel/blog/novo', '/painel/blog/guia-teste/editar'] as $path) {
            $this->get($path)->assertOk()->assertSee('id="blog-form"', false)->assertDontSee('id="blog-list"', false)->assertSee('/painel/assets/blog-editor/editorjs.js');
        }
        foreach (['editorjs', 'header', 'list', 'quote'] as $asset) {
            $this->get('/painel/assets/blog-editor/'.$asset.'.js')->assertOk()->assertHeader('Content-Type', 'application/javascript');
        }
        $this->get('/painel/assets/blog-editor/unknown.js')->assertNotFound();
        $this->get('/painel/blog/../editar')->assertNotFound();
        Http::assertNothingSent();
    }

    public function test_internal_service_requires_permission_and_cannot_be_used_as_open_proxy(): void
    {
        $user = $this->owner();
        $this->actingAs($user);
        Http::fake(['http://127.0.0.1:3011/api/admin/users' => Http::response(['users' => []])]);
        $this->withHeader('Cookie', 'comparacel_backend_session=original-encrypted; unrelated=do-not-forward')->getJson('/painel/servicos/users')->assertOk()->assertJsonPath('users', []);
        Http::assertSent(fn ($request) => $request->header('X-Admin-Service') === ['Bearer '.str_repeat('s', 48)] && $request->header('Cookie') === ['comparacel_backend_session=original-encrypted']);
        $this->getJson('/painel/servicos/secrets')->assertNotFound();
        $this->getJson('/painel/servicos/auth/session')->assertNotFound();
        $this->getJson('/painel/servicos/seo/oauth/callback')->assertNotFound();
    }

    public function test_employee_cannot_open_or_call_administrator_modules(): void
    {
        $user = $this->owner();
        $user->forceFill(['email' => 'staff@example.test'])->save();
        app(DocumentStore::class)->commit([['path' => 'adminUserAccess/owner', 'operation' => 'set', 'data' => ['role' => 'employee', 'permissions' => ['products.view']]]], []);
        $this->actingAs($user)->get('/painel/usuarios')->assertForbidden();
        $this->getJson('/painel/servicos/users')->assertForbidden();
        $this->get('/painel/seo')->assertForbidden();
        $this->get('/painel/extensao')->assertForbidden();
        $this->get('/painel/blog/novo')->assertForbidden();
        $this->get('/painel/blog/guia-teste/editar')->assertForbidden();
        $this->get('/painel/assets/blog-editor/editorjs.js')->assertForbidden();
        $this->get('/painel/integracoes')->assertOk();
        Http::assertNothingSent();
    }

    public function test_service_conflicts_are_returned_without_a_success_message(): void
    {
        $this->actingAs($this->owner());
        Http::fake(['http://127.0.0.1:3011/api/admin/products/phone' => Http::response(['error' => 'O produto mudou.'], 409)]);
        $this->patchJson('/painel/servicos/products/phone', ['id' => 'phone', 'revision' => 1])->assertConflict()->assertJsonPath('error', 'O produto mudou.');
    }

    public function test_handoff_is_bound_to_the_management_browser_and_can_only_be_consumed_once(): void
    {
        $user = $this->owner();
        $nonce = str_repeat('a', 64);
        $handoff = app(LoginHandoff::class);
        $ticket = $handoff->issue($user, $nonce);
        $this->assertSame($user->id, $handoff->consume($ticket, $nonce)->id);
        $this->assertDatabaseMissing('firebase_documents', ['document_path' => 'adminLoginTickets/'.hash('sha256', $ticket)]);
        $this->expectException(HttpException::class);
        $handoff->consume($ticket, $nonce);
    }

    public function test_handoff_rejects_a_different_browser_nonce_without_consuming_the_ticket(): void
    {
        $ticket = app(LoginHandoff::class)->issue($this->owner(), str_repeat('a', 64));
        try {
            app(LoginHandoff::class)->consume($ticket, str_repeat('b', 64));
            $this->fail('Different browser must be rejected.');
        } catch (HttpException $error) {
            $this->assertSame(401, $error->getStatusCode());
        }
        $this->assertDatabaseHas('firebase_documents', ['document_path' => 'adminLoginTickets/'.hash('sha256', $ticket)]);
    }

    public function test_handoff_rechecks_revocation_and_expiry(): void
    {
        $user = $this->owner();
        $nonce = str_repeat('a', 64);
        $ticket = app(LoginHandoff::class)->issue($user, $nonce);
        $user->forceFill(['disabled' => true])->save();
        try {
            app(LoginHandoff::class)->consume($ticket, $nonce);
            $this->fail('Disabled account must be rejected.');
        } catch (HttpException $error) {
            $this->assertSame(403, $error->getStatusCode());
        }
        $user->forceFill(['disabled' => false])->save();
        app(DocumentStore::class)->commit([['path' => 'adminLoginTickets/'.hash('sha256', $ticket), 'operation' => 'update', 'data' => ['expires' => time() - 1]]], []);
        $this->expectException(HttpException::class);
        app(LoginHandoff::class)->consume($ticket, $nonce);
    }

    public function test_management_login_keeps_the_google_registered_callback_on_main_domain(): void
    {
        $response = $this->get('https://gerencia.comparacel.com.br/painel/google')->assertRedirect();
        $target = parse_url($response->headers->get('Location'));
        $this->assertSame('comparacel.com.br', $target['host']);
        $this->assertSame('/painel/google', $target['path']);
        parse_str($target['query'], $query);
        $this->assertMatchesRegularExpression('/^[a-f0-9]{64}$/', $query['handoff']);
        $this->assertSame($query['handoff'], session('admin_browser_nonce'));
    }

    public function test_service_gateway_requires_csrf_on_mutations(): void
    {
        $this->actingAs($this->owner());
        $this->app->detectEnvironment(fn () => 'local');
        $this->postJson('/painel/servicos/users', ['uid' => 'someone'])->assertStatus(419);
        Http::assertNothingSent();
    }

    public function test_json_gateway_preserves_empty_strings_and_editorial_whitespace(): void
    {
        $this->actingAs($this->owner());
        Http::fake(['http://127.0.0.1:3011/api/admin/products/phone' => Http::response(['product' => ['id' => 'phone']])]);
        $this->patchJson('/painel/servicos/products/phone', ['id' => 'phone', 'imageUrl' => '', 'description' => "  Espaço editorial\n", 'specs' => [['value' => '']]])->assertOk();
        Http::assertSent(fn ($request) => $request['imageUrl'] === '' && $request['description'] === "  Espaço editorial\n" && $request['specs'][0]['value'] === '');
    }

    public function test_price_inventory_excludes_merged_records_and_keeps_checked_dates(): void
    {
        $this->actingAs($this->owner());
        foreach (['phone', 'archived'] as $id) {
            app(DocumentStore::class)->commit([['path' => 'products/'.$id, 'operation' => 'set', 'data' => ['name' => $id, 'mergedInto' => $id === 'archived' ? 'phone' : null, 'offers' => [['id' => 'offer', 'storeName' => 'Amazon', 'priceCents' => 12345, 'priceCheckedAt' => ['__comparacel_timestamp' => '2026-10-20T10:00:00Z']]]]]], []);
        }
        $this->getJson('/painel/precos-dados')->assertOk()->assertJsonCount(1, 'products')->assertJsonPath('products.0.id', 'phone')->assertJsonPath('products.0.offers.0.price', 123.45)->assertJsonPath('products.0.offers.0.priceUpdatedAt', '2026-10-20T10:00:00Z');
        $this->get('/painel/produtos')->assertOk()->assertDontSee('archived');
    }

    public function test_expired_ajax_sessions_return_unauthorized_instead_of_a_successful_login_page(): void
    {
        $this->postJson('/painel/servicos/extension', [])->assertUnauthorized()->assertJsonPath('error', 'Sua sessão expirou. Entre com Google novamente.');
        Http::assertNothingSent();
    }

    public function test_a_valid_csrf_header_allows_the_authenticated_gateway_request(): void
    {
        $this->actingAs($this->owner());
        $this->app->detectEnvironment(fn () => 'local');
        Http::fake(['http://127.0.0.1:3011/api/admin/categories' => Http::response(['saved' => true])]);
        $this->withSession(['_token' => 'browser-token'])->withHeader('X-CSRF-TOKEN', 'browser-token')->postJson('/painel/servicos/categories', ['name' => 'Categoria', 'slug' => 'categoria'])->assertOk()->assertJsonPath('saved', true);
    }
}
