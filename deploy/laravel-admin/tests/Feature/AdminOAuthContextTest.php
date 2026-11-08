<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Http;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\GoogleProvider;
use Tests\TestCase;

class AdminOAuthContextTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'forbidden', 'session.driver' => 'array', 'admin.enabled' => true, 'admin.frontend_url' => 'https://comparacel.com.br', 'services.google' => ['client_id' => 'test', 'client_secret' => 'test', 'redirect' => 'https://comparacel.com.br/api/auth/google/callback']]);
        Http::preventStrayRequests();
        Socialite::shouldReceive('driver')->with('google')->andReturnUsing(fn () => new GoogleProvider(app('request'), 'test', 'test', 'https://comparacel.com.br/api/auth/google/callback'));
    }

    public function test_public_login_discards_a_cancelled_administration_handoff(): void
    {
        $this->withSession(['admin_mvc_login' => true, 'admin_mvc_handoff' => str_repeat('a', 64)])->getJson('/auth/google/redirect')->assertOk()->assertSessionMissing('admin_mvc_login')->assertSessionMissing('admin_mvc_handoff');
        Http::assertNothingSent();
    }

    public function test_management_login_retains_its_new_handoff_after_starting_google(): void
    {
        $nonce = str_repeat('b', 64);
        $this->get('https://comparacel.com.br/painel/google?handoff='.$nonce)->assertRedirect()->assertSessionHas('admin_mvc_login', true)->assertSessionHas('admin_mvc_handoff', $nonce);
        Http::assertNothingSent();
    }
}
