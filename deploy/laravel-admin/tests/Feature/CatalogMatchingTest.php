<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\CatalogMatching\MatchingRepository;
use App\Support\DocumentStore;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class CatalogMatchingTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('comparacel_local_test', config('database.connections.mysql.database'));
        config(['services.frontend.token' => str_repeat('t', 48), 'catalog_matching.opensearch.enabled' => false]);
        Http::preventStrayRequests();
        DB::table('firebase_imports')->insert(['id' => '11111111-1111-1111-1111-111111111111', 'checksum' => str_repeat('c', 64), 'source_project' => 'test', 'manifest' => '{}', 'created_at' => now()]);
    }

    public function beforeRefreshingDatabase(): void
    {
        $this->assertSame('comparacel_local_test', config('database.connections.mysql.database'));
    }

    private function product(string $id, array $changes = []): void
    {
        $data = array_replace(['name' => 'Cafeteira Passione Preta 127V', 'brandName' => 'TRES', 'categorySlug' => 'cafeteiras', 'isActive' => true,
            'specs' => [['name' => 'Nome do modelo', 'value_text' => 'Passione']], 'offers' => []], $changes);
        app(DocumentStore::class)->commit([['path' => 'products/'.$id, 'operation' => 'set', 'data' => $data]], []);
    }

    private function capture(array $changes = []): array
    {
        return array_replace(['source' => 'mercadolivre', 'external_id' => 'item-MLB123456789', 'name' => 'Cafeteira Espresso Três Corações Passione Preto 127V', 'brand' => '3 Corações', 'category' => 'cafeteiras', 'item_condition' => 'new', 'specs' => [['name' => 'Modelo', 'value' => 'Passione']]], $changes);
    }

    private function match(array $capture, ?string $target = null): TestResponse
    {
        return $this->withToken(str_repeat('t', 48))->postJson('/api/v1/internal/catalog-match', ['capture' => $capture, 'target_product_id' => $target]);
    }

    public function test_authentication_is_required(): void
    {
        $this->postJson('/api/v1/internal/catalog-match', ['capture' => $this->capture()])->assertForbidden();
    }

    public function test_same_external_ad_has_priority_and_repeating_it_does_not_create_products_or_offers(): void
    {
        $this->product('existing', ['offers' => [['id' => 'offer-old', 'storeName' => 'Mercado Livre', 'external_id' => 'item-MLB123456789', 'priceCents' => 30000, 'is_available' => true]]]);
        for ($attempt = 0; $attempt < 2; $attempt++) {
            $this->match($this->capture(['specs' => []]))->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('method', 'external_id')->assertJsonPath('product_id', 'existing');
        }
        $this->assertDatabaseCount('products', 1);
        $this->assertDatabaseCount('catalog_match_products', 1);
        $this->assertCount(1, app(MatchingRepository::class)->product('existing')['data']['offers']);
        $this->assertDatabaseCount('catalog_match_decisions', 2);
    }

    public function test_new_store_ad_matches_existing_product_by_manufacturer_model_and_variants(): void
    {
        $this->product('passione');
        $this->match($this->capture())->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('method', 'manufacturer_model')->assertJsonPath('product_id', 'passione');
        Http::assertNothingSent();
    }

    public function test_valid_gtin_matches_even_when_title_and_attributes_are_incomplete(): void
    {
        $this->product('barcode-product', ['specs' => [['name' => 'EAN', 'value_text' => '4006381333931']]]);
        $this->match($this->capture(['name' => 'Produto TRES', 'specs' => [], 'gtin' => '4006381333931']))->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('method', 'gtin');
    }

    public function test_distinct_variants_and_accessories_are_not_linked(): void
    {
        $this->product('passione');
        foreach (['Cafeteira Passione Preta 220V', 'Refil para Cafeteira Passione Preta 127V'] as $name) {
            $this->match($this->capture(['name' => $name]))->assertOk()->assertJsonPath('status', 'new')->assertJsonPath('product_id', null);
        }
    }

    public function test_uncertain_capture_and_ambiguous_duplicates_remain_pending_without_new_products(): void
    {
        $this->product('passione-one');
        $this->match($this->capture(['name' => 'Cafeteira Passione Preta']))->assertOk()->assertJsonPath('status', 'pending');
        $this->product('passione-two');
        config(['catalog_matching.minimum_margin' => 0]);
        $this->match($this->capture())->assertOk()->assertJsonPath('status', 'pending');
        $this->match($this->capture())->assertOk()->assertJsonPath('status', 'pending');
        $this->assertDatabaseCount('catalog_match_reviews', 1);
        $this->assertDatabaseCount('products', 2);
        $this->withToken(str_repeat('t', 48))->postJson('/api/v1/internal/catalog-match-reviews')->assertOk()->assertJsonPath('total', 1);
    }

    public function test_opensearch_only_retrieves_candidates_and_raw_scores_are_not_confidence(): void
    {
        $this->product('passione');
        config(['catalog_matching.opensearch.enabled' => true, 'catalog_matching.opensearch.url' => 'http://127.0.0.1:19200']);
        Http::fake(['*/_search' => Http::response(['hits' => ['hits' => [['_id' => 'passione', '_score' => 3487.72]]]])]);
        $response = $this->match($this->capture(['specs' => []]), 'passione')->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('score_type', 'evidence_points');
        $this->assertLessThanOrEqual(100, $response->json('score'));
        $this->assertSame(3487.72, $response->json('candidates.0.opensearch_score'));
        Http::assertSentCount(1);
    }

    public function test_search_outage_without_proof_does_not_create_a_duplicate(): void
    {
        config(['catalog_matching.opensearch.enabled' => true, 'catalog_matching.opensearch.url' => 'http://127.0.0.1:19200']);
        Http::fake(['*/_search' => Http::response([], 503)]);
        $this->match($this->capture(['name' => 'Produto sem identificação', 'specs' => [], 'brand' => '']))->assertOk()->assertJsonPath('status', 'pending');
        $this->assertDatabaseCount('products', 0);
    }

    public function test_new_identity_has_stable_creation_id_and_thresholds_are_configurable(): void
    {
        $first = $this->match($this->capture())->assertOk()->assertJsonPath('status', 'new')->json('creation_id');
        $second = $this->match($this->capture())->assertOk()->json('creation_id');
        $this->assertSame($first, $second);
        $this->product('passione');
        config(['catalog_matching.safe_score' => 100]);
        $this->match($this->capture())->assertOk()->assertJsonPath('status', 'pending')->assertJsonPath('thresholds.safe', 100);
    }

    public function test_projection_tracks_updates_and_deletions_without_rebuilding_the_catalogue(): void
    {
        $this->product('passione');
        $this->assertDatabaseCount('catalog_match_products', 1);
        app(DocumentStore::class)->commit([['path' => 'products/passione', 'operation' => 'delete']], []);
        $this->assertDatabaseCount('catalog_match_products', 0);
        $this->assertDatabaseCount('catalog_match_keys', 0);
    }

    public function test_create_link_update_round_trip_is_idempotent_across_stores(): void
    {
        $first = $this->match($this->capture(['source' => 'amazon', 'external_id' => 'B012345678']))->assertOk()->json('creation_id');
        $second = $this->match($this->capture())->assertOk()->json('creation_id');
        $this->assertSame($first, $second, 'Concurrent first captures share the same deterministic creation identity');
        $amazon = ['id' => 'offer-amazon-B012345678', 'storeName' => 'Amazon', 'external_id' => 'B012345678', 'is_available' => true, 'priceCents' => 30000];
        $this->product($first, ['offers' => [$amazon]]);
        $this->match($this->capture())->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('product_id', $first);
        $mercado = ['id' => 'offer-ml-123456789', 'storeName' => 'Mercado Livre', 'external_id' => 'item-MLB123456789', 'is_available' => true, 'priceCents' => 28000];
        $this->product($first, ['offers' => [$amazon, $mercado]]);
        for ($attempt = 0; $attempt < 2; $attempt++) {
            $this->match($this->capture())->assertOk()->assertJsonPath('method', 'external_id')->assertJsonPath('product_id', $first);
            $mercado['priceCents'] = 27000;
            $this->product($first, ['offers' => [$amazon, $mercado]]);
        }
        $this->assertDatabaseCount('products', 1);
        $this->assertCount(2, app(MatchingRepository::class)->product($first)['data']['offers']);
        $this->assertSame(27000, app(MatchingRepository::class)->product($first)['data']['offers'][1]['priceCents']);
    }

    public function test_external_ids_are_scoped_to_store_and_conflicting_barcodes_require_review(): void
    {
        $this->product('amazon-ad', ['offers' => [['storeName' => 'Amazon', 'external_id' => 'B012345678']]]);
        $this->match($this->capture(['external_id' => 'B012345678', 'name' => 'Geladeira Outra Marca', 'brand' => 'Outra', 'category' => 'geladeiras', 'specs' => []]))->assertOk()->assertJsonPath('status', 'new');
        $this->product('gtin-ad', ['specs' => [['name' => 'EAN', 'value_text' => '4006381333931']]]);
        $this->match($this->capture(['name' => 'Cafeteira Passione Vermelha 127V', 'gtin' => '4006381333931']))->assertOk()->assertJsonPath('status', 'pending');
    }

    public function test_responsible_user_can_review_unknown_data_and_the_next_scrape_reuses_the_link(): void
    {
        $this->product('passione');
        $capture = $this->capture(['name' => 'Cafeteira Passione Preta']);
        $this->match($capture)->assertOk()->assertJsonPath('status', 'pending');
        config(['admin.enabled' => true, 'admin.emails' => ['owner@example.test'], 'admin.frontend_url' => 'https://comparacel.com.br']);
        $user = User::factory()->create(['firebase_uid' => 'reviewer', 'email' => 'owner@example.test', 'email_verified_at' => now(), 'google_subject' => 'google-reviewer']);
        $id = DB::table('catalog_match_reviews')->value('listing_hash');
        $this->actingAs($user)->get('/painel/integracoes')->assertOk()->assertSee('Ofertas pendentes de correspondência');
        $this->actingAs($user)->post('/painel/correspondencias/'.$id.'/aprovar', ['product_id' => 'passione', 'confirmed' => '1'])->assertRedirect();
        $this->match($capture)->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('method', 'external_id');
        $this->assertDatabaseCount('products', 1);
    }

    public function test_legacy_numeric_brand_reference_is_resolved_before_comparing(): void
    {
        app(DocumentStore::class)->commit([['path' => 'brands/80', 'operation' => 'set', 'data' => ['name' => 'TRES']]], []);
        $this->product('legacy-passione', ['brandName' => '', 'brand' => 80]);
        $this->match($this->capture())->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('product_id', 'legacy-passione');
    }

    public function test_kabum_network_product_gets_new_marketplace_match_without_confusing_bandwidth(): void
    {
        $this->product('intelbras-ap310', ['name' => 'Access Point Intelbras AP 310, 300Mbps - 4750008', 'brandName' => 'Intelbras', 'categorySlug' => 'redes', 'specs' => [], 'offers' => [['id' => 'kabum', 'storeName' => 'KaBuM', 'external_id' => '4750008', 'priceCents' => 30000]]]);
        $this->product('intelbras-ap360', ['name' => 'Access Point Intelbras AP 360, 300Mbps - 4750009', 'brandName' => 'Intelbras', 'categorySlug' => 'redes', 'specs' => []]);
        $this->match($this->capture(['name' => 'Access Point Intelbras Ap 310, 300mbps - 4750008', 'brand' => 'Intelbras', 'category' => 'redes', 'specs' => [['name' => 'Modelo', 'value' => '7896637676526']]]), 'intelbras-ap310')
            ->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('product_id', 'intelbras-ap310');
        foreach (['Roteador Access Point 300mbps AP300 Intelbras', 'Mercusys MW301R roteador multimodo sem fio 300Mbps'] as $name) {
            $this->match($this->capture(['name' => $name, 'brand' => str_contains($name, 'Intelbras') ? 'Intelbras' : 'Mercusys', 'category' => 'redes', 'specs' => []]), 'intelbras-ap310')
                ->assertOk()->assertJsonPath('status', 'pending')->assertJsonPath('product_id', null);
        }
    }

    public function test_exact_local_identity_skips_opensearch_even_for_requested_product(): void
    {
        $this->product('passione');
        config(['catalog_matching.opensearch.enabled' => true, 'catalog_matching.opensearch.url' => 'http://127.0.0.1:19200']);
        $this->match($this->capture(), 'passione')->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('search.used', false);
        Http::assertNothingSent();
    }

    private function offer(array $capture, string $target): TestResponse
    {
        return $this->withToken(str_repeat('t', 48))->postJson('/api/v1/internal/catalog-match', ['purpose' => 'offer', 'capture' => $capture, 'target_product_id' => $target]);
    }

    public function test_offer_uses_selected_product_and_accepts_missing_color_with_same_manufacturer_model(): void
    {
        $this->product('samsung-12k', ['name' => 'Ar-condicionado Split Samsung Inverter Windfree Ai 12.000 Btus Frio Sem Vento AR12DYFAAWKNAZ', 'brandName' => 'Samsung', 'categorySlug' => 'ar-condicionado', 'specs' => [['name' => 'Cor', 'value' => 'Branco'], ['name' => 'Voltagem', 'value' => '220V']]]);
        $this->product('samsung-9k', ['name' => 'Ar Condicionado Split Hi Wall Samsung Ultra Ai Inverter 9.000 Btus Frio R-32', 'brandName' => 'Samsung', 'categorySlug' => 'ar-condicionado', 'specs' => []]);
        $capture = $this->capture(['name' => 'Ar Condicionado Split Hi Wall Inverter Samsung WindFree AI 12000 BTU/h Frio AR12DYFAAWKNAZ – 220 Volts', 'brand' => 'Samsung', 'category' => 'ar-condicionado', 'specs' => []]);
        $this->offer($capture, 'samsung-12k')->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('product_id', 'samsung-12k')->assertJsonPath('purpose', 'offer')->assertJsonPath('search.used', false);
        $this->offer($capture, 'samsung-9k')->assertOk()->assertJsonPath('status', 'pending')->assertJsonPath('score', 0);
        Http::assertNothingSent();
    }

    public function test_offer_accepts_compatible_brand_and_title_without_exact_model_specifications(): void
    {
        $this->product('windfree', ['name' => 'Ar Condicionado Split Samsung Windfree AI 12.000 BTUs Frio Branco 220V', 'brandName' => 'Samsung', 'categorySlug' => 'ar-condicionado', 'specs' => []]);
        $capture = $this->capture(['name' => 'Samsung Windfree AI Split Inverter 12000 BTUs Só Frio 220V', 'brand' => 'Samsung', 'category' => 'ar-condicionado', 'specs' => []]);
        $this->offer($capture, 'windfree')->assertOk()->assertJsonPath('status', 'matched');
        foreach (['Samsung Windfree AI Split 9000 BTUs Frio 220V', 'Samsung Windfree AI Split 12000 BTUs Frio 127V', 'Suporte para Samsung Windfree AI 12000 BTUs 220V'] as $name) {
            $this->offer(array_replace($capture, ['name' => $name]), 'windfree')->assertOk()->assertJsonPath('status', 'pending');
        }
        $this->offer(array_replace($capture, ['brand' => 'Elgin']), 'windfree')->assertOk()->assertJsonPath('status', 'pending');
    }

    public function test_offer_variants_follow_explicit_title_instead_of_hidden_or_partial_specs(): void
    {
        $this->product('fridge-title', ['name' => 'Geladeira Brastemp Frost Free 385 Litros Duplex Branca BRM46MB', 'brandName' => 'Brastemp', 'categorySlug' => 'geladeiras', 'specs' => [
            ['name' => 'Voltagem', 'value' => '127V'], ['name' => 'Capacidade refrigerador', 'value' => '291 litros'], ['name' => 'Capacidade freezer', 'value' => '94 litros'],
        ]]);
        $capture = $this->capture(['name' => 'Geladeira Brastemp Frost Free 385 Litros Duplex Branca BRM46MB 220V', 'brand' => 'Brastemp', 'category' => 'geladeiras', 'specs' => [['name' => 'Capacidade', 'value' => '375 litros']]]);
        $this->offer($capture, 'fridge-title')->assertOk()->assertJsonPath('status', 'matched');
        $this->offer(array_replace($capture, ['name' => 'Geladeira Brastemp Frost Free 460 Litros Duplex Branca BRM46MB 220V']), 'fridge-title')->assertOk()->assertJsonPath('status', 'pending');
        $this->product('generic-title', ['name' => 'Liquidificador Arno Power Max LN50', 'brandName' => 'Arno', 'categorySlug' => 'liquidificador', 'specs' => [['name' => 'Cor', 'value' => 'Preto'], ['name' => 'Voltagem', 'value' => '127V']]]);
        $this->offer($this->capture(['name' => 'Liquidificador Arno Power Max LN50 Vermelho 220V', 'brand' => 'Arno', 'category' => 'liquidificador', 'specs' => []]), 'generic-title')->assertOk()->assertJsonPath('status', 'matched');
    }

    public function test_btu_count_is_not_a_manufacturer_model(): void
    {
        $identity = new \App\Support\CatalogMatching\ProductIdentity;
        $left = $identity->make(['name' => 'Ar Condicionado Portátil 9000 Btus 127v 3 Em 1 Kian Branco', 'brand' => 'Kian', 'specs' => [['name' => 'Modelo', 'value' => '33.385']]]);
        $right = $identity->make(['name' => 'Ar Condicionado Portátil Kian 127V 9.000 BTU 3 em 1 C/Controle Remoto Branco', 'brand' => 'Kian']);
        $this->assertNotContains('btu3', $right['models']);
        $result = (new \App\Support\CatalogMatching\ProductComparator)->compareOffer($left, $right);
        $this->assertTrue($result['proof']);
        $this->assertSame([], $result['conflicts']);
    }

    public function test_offer_never_moves_an_ad_from_another_existing_product(): void
    {
        $this->product('passione');
        $this->product('owner', ['offers' => [['id' => 'ml', 'storeName' => 'Mercado Livre', 'external_id' => 'item-MLB123456789', 'is_available' => true]]]);
        $this->offer($this->capture(), 'passione')->assertOk()->assertJsonPath('status', 'pending')->assertJsonPath('conflicts.0', 'Anúncio já vinculado a outra ficha');
    }

    public function test_visual_evidence_requires_brand_attributes_and_never_overrides_variant_conflicts(): void
    {
        $this->product('speaker', ['name' => 'Caixa Som Samsung Portatil Bluetooth Festa Preto 127V', 'brandName' => 'Samsung', 'categorySlug' => 'audio', 'specs' => []]);
        $capture = $this->capture(['name' => 'Samsung Som Portatil Radio Preto 127V', 'brand' => 'Samsung', 'category' => 'audio', 'specs' => []]);
        $this->offer($capture, 'speaker')->assertOk()->assertJsonPath('status', 'pending');
        $visual = ['method' => 'normalized_pixels_v1', 'similarity' => 0.99, 'informative' => true];
        $capture['visual'] = $visual;
        $this->offer($capture, 'speaker')->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('method', 'offer_brand_attributes_image')->assertJsonPath('candidates.0.engine', 'python_rapidfuzz_v2');
        $this->offer(array_replace($capture, ['visual' => array_replace($visual, ['informative' => false])]), 'speaker')->assertOk()->assertJsonPath('status', 'pending');
        $this->offer(array_replace($capture, ['visual' => array_replace($visual, ['similarity' => 0.85])]), 'speaker')->assertOk()->assertJsonPath('status', 'pending');
        $this->offer(array_replace($capture, ['name' => 'Samsung Som Portatil Radio Preto 220V']), 'speaker')->assertOk()->assertJsonPath('status', 'pending')->assertJsonPath('score', 0);
        $this->offer(array_replace($capture, ['brand' => 'Philco']), 'speaker')->assertOk()->assertJsonPath('status', 'pending');
        $details = json_decode(DB::table('catalog_match_decisions')->where('status', 'matched')->value('details'), true);
        $this->assertSame(0.99, $details['candidates'][0]['visual']['similarity']);
    }

    public function test_audit_rechecks_identity_instead_of_trusting_an_existing_external_link(): void
    {
        $this->product('passione', ['offers' => [['id' => 'amazon', 'storeName' => 'Amazon', 'external_id' => 'B012345678']]]);
        $capture = $this->capture(['source' => 'amazon', 'external_id' => 'B012345678', 'name' => 'Cafeteira TRES Preta 127V', 'specs' => []]);
        $this->offer($capture, 'passione')->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('method', 'external_id');
        $this->withToken(str_repeat('t', 48))->postJson('/api/v1/internal/catalog-match', ['purpose' => 'audit', 'capture' => $capture, 'target_product_id' => 'passione'])->assertOk()->assertJsonPath('status', 'pending')->assertJsonPath('purpose', 'audit');
        $capture = $this->capture(['source' => 'kabum', 'external_id' => '123456']);
        $this->withToken(str_repeat('t', 48))->postJson('/api/v1/internal/catalog-match', ['purpose' => 'audit', 'capture' => $capture, 'target_product_id' => 'passione'])->assertOk()->assertJsonPath('status', 'matched')->assertJsonPath('candidates.0.engine', 'python_rapidfuzz_v2');
    }
}
