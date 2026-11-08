<?php

namespace Tests\Feature;

use App\Support\CatalogMatching\MatchingRepository;
use Mockery;
use Tests\TestCase;

class AwinIdentityEndpointTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['services.frontend.token' => str_repeat('t', 48)]);
    }

    private function checks(): array
    {
        return ['checks' => [['key' => 'row-1', 'product_id' => 'phone', 'capture' => [
            'name' => 'Celular Samsung Galaxy S25 128GB Preto', 'brand' => 'Samsung', 'ean' => '4006381333931',
        ]]]];
    }

    public function test_endpoint_requires_service_auth_and_validates_batch_before_reading(): void
    {
        $repository = Mockery::mock(MatchingRepository::class);
        $repository->shouldNotReceive('product');
        $this->app->instance(MatchingRepository::class, $repository);
        $this->postJson('/api/v1/internal/catalog-match-awin', $this->checks())->assertUnauthorized();
        $this->withToken(str_repeat('t', 48))->postJson('/api/v1/internal/catalog-match-awin', ['checks' => []])->assertUnprocessable();
        $checks = $this->checks();
        $checks['checks'][] = $checks['checks'][0];
        $this->withToken(str_repeat('t', 48))->postJson('/api/v1/internal/catalog-match-awin', $checks)->assertUnprocessable();
    }

    public function test_endpoint_compares_current_revision_without_writes_and_returns_pending_for_missing_product(): void
    {
        $repository = Mockery::mock(MatchingRepository::class);
        $repository->shouldReceive('product')->once()->with('phone')->andReturn(['data' => [
            'name' => 'Celular Samsung Galaxy S25 128GB Preto', 'brandName' => 'Samsung', 'categorySlug' => 'celulares',
            'adminRevision' => 7, 'specs' => [['name' => 'EAN', 'value' => '4006381333931']],
        ]]);
        $repository->shouldReceive('product')->once()->with('missing')->andReturn(null);
        $this->app->instance(MatchingRepository::class, $repository);
        $checks = $this->checks();
        $checks['checks'][] = ['key' => 'row-2', 'product_id' => 'missing', 'capture' => $checks['checks'][0]['capture']];
        $this->withToken(str_repeat('t', 48))->postJson('/api/v1/internal/catalog-match-awin', $checks)->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('decisions.0.exact', true)
            ->assertJsonPath('decisions.0.revision', 7)->assertJsonPath('decisions.1.exact', false);
    }
}
