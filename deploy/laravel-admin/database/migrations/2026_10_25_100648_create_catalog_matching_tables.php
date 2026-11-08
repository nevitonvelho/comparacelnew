<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('catalog_match_products', function (Blueprint $table): void {
            $table->char('product_hash', 64)->primary();
            $table->string('product_id', 400)->unique();
            $table->text('title');
            $table->string('category', 191)->nullable()->index();
            $table->string('brand', 191)->nullable()->index();
            $table->json('identity');
            $table->timestamp('updated_at');
        });
        Schema::create('catalog_match_keys', function (Blueprint $table): void {
            $table->char('id', 64)->primary();
            $table->char('lookup_hash', 64)->index();
            $table->char('product_hash', 64)->index();
            $table->string('kind', 20);
        });
        Schema::create('catalog_match_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->char('listing_hash', 64)->index();
            $table->string('source', 30);
            $table->string('external_id', 160);
            $table->string('status', 20)->index();
            $table->string('product_id', 400)->nullable();
            $table->unsignedSmallInteger('score');
            $table->json('details');
            $table->timestamp('created_at');
        });
        Schema::create('catalog_match_reviews', function (Blueprint $table): void {
            $table->char('listing_hash', 64)->primary();
            $table->uuid('decision_id');
            $table->string('status', 20)->default('pending')->index();
            $table->json('capture');
            $table->json('decision');
            $table->timestamp('created_at');
            $table->timestamp('updated_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('catalog_match_reviews');
        Schema::dropIfExists('catalog_match_decisions');
        Schema::dropIfExists('catalog_match_keys');
        Schema::dropIfExists('catalog_match_products');
    }
};
