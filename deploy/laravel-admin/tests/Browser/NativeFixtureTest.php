<?php

namespace Tests\Browser;

use App\Models\User;
use App\Support\DocumentStore;
use GuzzleHttp\Client;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\Psr7\Response;
use Illuminate\Support\Facades\DB;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\GoogleProvider;
use Tests\TestCase;

class NativeFixtureTest extends TestCase
{
    public function test_prepare_browser_fixture_in_the_isolated_database(): void
    {
        $this->assertSame('comparacel_local_test', config('database.connections.mysql.database'));
        config(['session.driver' => 'database', 'session.cookie' => 'comparacel_backend_session', 'session.secure' => false, 'admin.enabled' => true, 'admin.emails' => ['owner@example.test'], 'admin.frontend_url' => 'http://127.0.0.1:8000', 'services.frontend.token' => str_repeat('b', 48), 'services.google' => ['client_id' => 'test', 'client_secret' => 'test', 'redirect' => 'https://comparacel.com.br/api/auth/google/callback']]);
        DB::table('firebase_imports')->insertOrIgnore(['id' => '11111111-1111-1111-1111-111111111111', 'checksum' => str_repeat('b', 64), 'source_project' => 'browser-test', 'manifest' => '{}', 'created_at' => now()]);
        $user = User::where('email', 'owner@example.test')->first();
        if (! $user) {
            $user = User::factory()->create(['firebase_uid' => 'browser-owner', 'email' => 'owner@example.test', 'email_verified_at' => now(), 'google_subject' => 'browser-subject']);
        }
        $documents = ['brands/samsung' => ['name' => 'Samsung', 'slug' => 'samsung'], 'categories/celulares' => ['name' => 'Celulares', 'slug' => 'celulares', 'showOnHome' => true, 'homeOrder' => 1], 'stores/amazon' => ['name' => 'Amazon', 'slug' => 'amazon'], 'siteSettings/categories' => ['homeLimit' => 8]];
        foreach (['phone-one', 'phone-two'] as $index => $id) {
            $documents['products/'.$id] = ['name' => 'Samsung Galaxy S25 '.($index + 1), 'description' => 'Ficha para teste local.', 'brandId' => 'samsung', 'brandName' => 'Samsung', 'categorySlug' => 'celulares', 'isActive' => true, 'adminRevision' => 1, 'overallScore' => 7, 'imageUrl' => '', 'offers' => [['id' => 'amazon-1', 'storeId' => 'amazon', 'storeName' => 'Amazon', 'url' => 'https://amazon.com.br/dp/B000000001?tag=original', 'priceCents' => 12345, 'is_available' => true, 'external_id' => 'B000000001']], 'bestPriceCents' => 12345, 'specs' => [['keySlug' => 'ram', 'name' => 'RAM', 'group' => 'Memória', 'type' => 'number', 'value_number' => 8, 'unit' => 'GB', 'display' => '8 GB']], 'highlights' => [['kind' => 'pro', 'text' => 'Teste local']]];
        }
        $documents['blogPosts/guia-celular'] = ['slug' => 'guia-celular', 'title' => 'Guia de compra de celulares', 'description' => '', 'introduction' => '', 'category' => 'Guias', 'author' => 'Equipe', 'authorBio' => '', 'sections' => [], 'sources' => [], 'productIds' => [], 'coverUrl' => '', 'coverAlt' => '', 'status' => 'draft', 'reviewed' => false, 'publishAt' => '', 'createdAt' => now()->toISOString(), 'updatedAt' => now()->toISOString(), 'revision' => 1];
        foreach ($documents as $path => $data) {
            app(DocumentStore::class)->commit([['path' => $path, 'operation' => 'set', 'data' => $data]], []);
        }
        $queue = new MockHandler([new Response(200, [], json_encode(['access_token' => 'token', 'expires_in' => 3600])), new Response(200, [], json_encode(['sub' => $user->google_subject, 'email' => $user->email, 'email_verified' => true, 'name' => 'Owner']))]);
        Socialite::shouldReceive('driver')->with('google')->andReturnUsing(fn () => (new GoogleProvider(app('request'), 'test', 'test', 'https://comparacel.com.br/api/auth/google/callback'))->setHttpClient(new Client(['handler' => $queue])));
        $start = $this->get('http://127.0.0.1:8000/painel/google')->assertRedirect();
        parse_str(parse_url($start->headers->get('Location'), PHP_URL_QUERY), $parameters);
        $response = $this->get('/api/auth/google/callback?code=test&state='.$parameters['state'])->assertOk();
        $cookie = collect($response->headers->getCookies())->first(fn ($cookie) => $cookie->getName() === 'comparacel_backend_session');
        $this->assertNotNull($cookie);
        file_put_contents('/tmp/comparacel-native-browser-session.json', json_encode(['cookie' => $cookie->getValue()]));
        chmod('/tmp/comparacel-native-browser-session.json', 0600);
    }
}
