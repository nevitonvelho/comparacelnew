<?php

namespace Tests\Unit;

use App\Support\CatalogMatching\ProductComparator;
use App\Support\CatalogMatching\ProductIdentity;
use PHPUnit\Framework\TestCase;

class CatalogIdentityTest extends TestCase
{
    private function identity(array $changes = []): array
    {
        return (new ProductIdentity)->make(array_replace(['name' => 'Cafeteira Passione Preta 127V', 'brand' => 'TRES', 'category' => 'cafeteiras', 'specs' => [['name' => 'Nome do modelo', 'value' => 'Passione']]], $changes));
    }

    public function test_validates_gtin_check_digits_and_preserves_leading_zeroes(): void
    {
        $identity = new ProductIdentity;
        $this->assertSame('04006381333931', $identity->validGtin('4006381333931'));
        $this->assertNull($identity->validGtin('4006381333932'));
        $this->assertNull($identity->validGtin('0000000000000'));
        $this->assertNull($identity->validGtin('not-a-barcode'));
    }

    public function test_real_model_label_and_brand_aliases_confirm_different_titles(): void
    {
        $expected = $this->identity();
        $actual = $this->identity(['name' => 'Cafeteira Espresso 3 Corações Passione Preto 127V', 'brand' => '3 Corações', 'specs' => [['name' => 'Modelo', 'value' => 'Passione']]]);
        $decision = (new ProductComparator)->compare($expected, $actual);
        $this->assertTrue($decision['proof']);
        $this->assertSame([], $decision['conflicts']);
        $this->assertGreaterThanOrEqual(80, $decision['score']);
    }

    public function test_missing_variant_is_unknown_instead_of_conflicting(): void
    {
        $decision = (new ProductComparator)->compare($this->identity(), $this->identity(['name' => 'Cafeteira Passione Preta']));
        $this->assertContains('voltage', $decision['unknown']);
        $this->assertSame([], $decision['conflicts']);
        $this->assertFalse($decision['proof']);
    }

    public function test_variant_differences_are_hard_conflicts(): void
    {
        foreach (['Cafeteira Passione Preta 220V', 'Cafeteira Passione Vermelha 127V', 'Cafeteira Passione Preta 127V Usada'] as $name) {
            $decision = (new ProductComparator)->compare($this->identity(), $this->identity(['name' => $name]));
            $this->assertFalse($decision['proof']);
            $this->assertNotEmpty($decision['conflicts']);
        }
        $this->assertFalse((new ProductComparator)->compare($this->identity(), $this->identity(['item_condition' => 'used']))['proof']);
        $make = fn (string $name): array => (new ProductIdentity)->make(['name' => $name, 'brand' => 'Samsung', 'category' => 'celulares']);
        $decision = (new ProductComparator)->compare($make('Samsung Galaxy S25 128GB Preto'), $make('Samsung Galaxy S25 256GB Preto'));
        $this->assertContains('Variante divergente: storage', $decision['conflicts']);
    }

    public function test_accessories_never_match_main_products_even_with_shared_model(): void
    {
        $decision = (new ProductComparator)->compare($this->identity(), $this->identity(['name' => 'Refil para Cafeteira Passione Preta 127V']));
        $this->assertContains('Acessório não corresponde ao produto principal', $decision['conflicts']);
        $this->assertFalse($decision['proof']);
    }

    public function test_title_similarity_alone_is_not_proof(): void
    {
        $identity = $this->identity(['specs' => []]);
        $this->assertFalse((new ProductComparator)->compare($identity, $identity)['proof']);
    }

    public function test_shared_gtin_can_prove_unknown_attributes_but_cannot_override_a_conflict(): void
    {
        $expected = $this->identity(['gtin' => '4006381333931']);
        $actual = $this->identity(['gtin' => '4006381333931', 'name' => 'Cafeteira Passione']);
        $this->assertTrue((new ProductComparator)->compare($expected, $actual)['proof']);
        $wrong = $this->identity(['gtin' => '4006381333931', 'name' => 'Cafeteira Passione Preta 220V']);
        $this->assertFalse((new ProductComparator)->compare($expected, $wrong)['proof']);
    }

    public function test_manufacturer_codes_ignore_formatting_without_ignoring_model_suffixes(): void
    {
        $expected = $this->identity(['name' => 'Cafeteira CM-15 Preta 127V', 'specs' => [['name' => 'Modelo', 'value' => 'CM-15']]]);
        $actual = $this->identity(['name' => 'Cafeteira CM15 Preto 127V', 'specs' => [['name' => 'Modelo', 'value' => 'CM15']]]);
        $this->assertTrue((new ProductComparator)->compare($expected, $actual)['proof']);
        $different = $this->identity(['name' => 'Cafeteira CM16 Preta 127V', 'specs' => [['name' => 'Modelo', 'value' => 'CM16']]]);
        $this->assertFalse((new ProductComparator)->compare($expected, $different)['proof']);
    }

    public function test_unknown_noncritical_attribute_is_not_a_false_conflict_or_a_model_veto(): void
    {
        $expected = $this->identity(['specs' => [['name' => 'Modelo', 'value' => 'Passione'], ['name' => 'Capacidade', 'value' => '0.65 L']]]);
        $decision = (new ProductComparator)->compare($expected, $this->identity());
        $this->assertContains('capacity', $decision['unknown']);
        $this->assertSame([], $decision['conflicts']);
        $this->assertTrue($decision['proof']);
    }

    public function test_multiple_product_barcodes_are_ambiguous_even_when_the_model_matches(): void
    {
        $expected = $this->identity(['specs' => [['name' => 'Modelo', 'value' => 'Passione'], ['name' => 'EAN', 'value' => '4006381333931'], ['name' => 'GTIN', 'value' => '7894900011517']]]);
        $decision = (new ProductComparator)->compare($expected, $expected);
        $this->assertContains('ambiguous_identifiers', $decision['unknown']);
        $this->assertFalse($decision['proof']);
    }

    public function test_stored_numeric_specs_use_display_or_number_when_value_text_is_empty(): void
    {
        $identity = $this->identity(['name' => 'Cafeteira Passione Preta', 'specs' => [['name' => 'Modelo', 'value_text' => 'Passione'], ['name' => 'Voltagem', 'type' => 'number', 'value_text' => '', 'value_number' => 127, 'display' => '127 V', 'unit' => 'V']]]);
        $this->assertSame(['127'], $identity['attributes']['voltage']);
        $this->assertTrue((new ProductComparator)->compare($identity, $this->identity())['proof']);
    }

    public function test_network_speed_is_not_a_model_and_split_model_codes_are_recognized(): void
    {
        $make = fn (string $name, array $specs = []): array => (new ProductIdentity)->make(['name' => $name, 'brand' => 'Intelbras', 'category' => 'redes', 'specs' => $specs]);
        $expected = $make('Access Point Intelbras AP 310, 300Mbps - 4750008');
        $actual = $make('Access Point Intelbras Ap 310, 300mbps - 4750008', [['name' => 'Modelo', 'value' => '7896637676526']]);
        $this->assertNotContains('300mbps', $expected['models']);
        $this->assertContains('ap310', $expected['models']);
        $this->assertSame([], $actual['explicit_models']);
        $match = (new ProductComparator)->compare($expected, $actual);
        $this->assertTrue($match['proof']);
        $this->assertGreaterThanOrEqual(80, $match['score']);
        $different = (new ProductComparator)->compare($expected, $make('Access Point Intelbras AP 360, 300Mbps - 4750009'));
        $this->assertFalse($different['proof']);
        $this->assertLessThan(40, $different['score']);
    }

    public function test_brand_can_be_read_from_title_but_never_invented_for_generic_listings(): void
    {
        $make = fn (string $name, string $brand): array => (new ProductIdentity)->make(['name' => $name, 'brand' => $brand, 'category' => 'redes']);
        $expected = $make('Roteador Mercusys MW301R 300Mbps', 'Mercusys');
        $this->assertTrue((new ProductComparator)->compare($expected, $make('Mercusys MW301R roteador multimodo 300Mbps', 'Genérico'))['proof']);
        $this->assertFalse((new ProductComparator)->compare($expected, $make('Roteador 300Mbps', 'Genérico'))['proof']);
    }
}
