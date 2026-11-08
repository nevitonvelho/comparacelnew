<?php

namespace Tests\Unit;

use App\Support\CatalogMatching\AwinIdentity;
use App\Support\CatalogMatching\ProductComparator;
use App\Support\CatalogMatching\ProductIdentity;
use PHPUnit\Framework\TestCase;

class AwinIdentityTest extends TestCase
{
    private function compare(array $capture = [], array $product = []): array
    {
        return (new AwinIdentity(new ProductIdentity, new ProductComparator))->compare(array_replace([
            'name' => 'Celular Samsung Galaxy S25 128GB 8GB RAM Preto', 'brandName' => 'Samsung', 'categorySlug' => 'celulares',
            'specs' => [['name' => 'EAN', 'value' => '4006381333931'], ['name' => 'MPN', 'value' => 'SM-S931B']],
        ], $product), array_replace([
            'name' => 'Celular Samsung Galaxy S25 128GB 8GB RAM Preto', 'brand' => 'Samsung', 'ean' => '4006381333931', 'mpn' => 'SM-S931B',
        ], $capture));
    }

    public function test_same_exact_variant_and_zero_padded_gtin_are_accepted(): void
    {
        $this->assertTrue($this->compare(['ean' => '04006381333931'])['exact']);
        $this->assertTrue($this->compare(['ean' => '', 'mpn' => 'SM S931B'])['exact']);
    }

    public function test_shared_barcode_never_overrides_variant_generation_brand_or_condition(): void
    {
        foreach (['256GB 8GB RAM Preto', '128GB 12GB RAM Preto', '128GB 8GB RAM Azul'] as $variant) {
            $this->assertFalse($this->compare(['name' => 'Celular Samsung Galaxy S25 '.$variant])['exact'], $variant);
        }
        $this->assertFalse($this->compare(['name' => 'Celular Samsung Galaxy S26 128GB 8GB RAM Preto'])['exact']);
        $this->assertFalse($this->compare(['name' => 'Celular Samsung Galaxy S25 Ultra 128GB 8GB RAM Preto'])['exact']);
        $this->assertFalse($this->compare(['brand' => 'Outra'])['exact']);
        $this->assertFalse($this->compare(['name' => 'Celular Samsung Galaxy S25 128GB 8GB RAM Preto usado'])['exact']);
        $this->assertFalse($this->compare([], ['name' => 'Celular Samsung Galaxy S25 128GB 8GB RAM Preto usado'])['exact']);
    }

    public function test_critical_missing_attributes_invalid_and_ambiguous_gtin_require_review(): void
    {
        foreach (['Celular Samsung Galaxy S25', 'Celular Samsung Galaxy S25 128GB Preto', 'Celular Samsung Galaxy S25 128GB 8GB RAM'] as $name) {
            $this->assertFalse($this->compare(['name' => $name])['exact'], $name);
        }
        $this->assertContains('invalid_gtin', $this->compare(['ean' => '4006381333932'])['unknown']);
        $this->assertFalse($this->compare(['ean' => '4006381333932'])['exact']);
        $this->assertFalse($this->compare([], ['familyGrouped' => true])['exact']);
        $result = $this->compare([], ['specs' => [['name' => 'EAN', 'value' => '4006381333931'], ['name' => 'GTIN', 'value' => '7894900011517']]]);
        $this->assertFalse($result['exact']);
        $this->assertContains('ambiguous_identifiers', $result['unknown']);
    }

    public function test_voltage_is_required_and_differences_block_even_with_same_gtin(): void
    {
        $product = ['name' => 'Cafeteira CM15 Preta 127V', 'brandName' => 'Marca', 'categorySlug' => 'cafeteiras', 'specs' => [['name' => 'EAN', 'value' => '4006381333931']]];
        foreach (['Cafeteira CM15 Preta 220V', 'Cafeteira CM15 Preta'] as $name) {
            $this->assertFalse($this->compare(['name' => $name, 'brand' => 'Marca', 'mpn' => ''], $product)['exact']);
        }
        $this->assertTrue($this->compare(['name' => 'Cafeteira CM15 Preto 127V', 'brand' => 'Marca', 'mpn' => ''], $product)['exact']);
    }

    public function test_plain_title_similarity_does_not_supply_product_identity(): void
    {
        $this->assertFalse($this->compare(['name' => 'Eletrônico Preto', 'ean' => '', 'mpn' => ''], ['name' => 'Eletrônico Preto', 'specs' => []])['exact']);
        $this->assertFalse($this->compare(['name' => 'Modelo'], ['name' => 'Modelo'])['exact']);
    }
}
