<?php

namespace App\Console\Commands;

use App\Support\CatalogMatching\MatchingRepository;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class SyncCatalogMatchingIndex extends Command
{
    protected $signature = 'catalog:matching-index {--chunk=200 : Products per batch}';

    protected $description = 'Build or refresh the non-destructive product/offer identity lookup projection';

    public function handle(MatchingRepository $repository): int
    {
        $count = 0;
        DB::table('products')->select(['source_hash', 'firebase_id'])->orderBy('source_hash')->chunkById(max(1, min(500, (int) $this->option('chunk'))), function ($products) use ($repository, &$count): void {
            foreach ($products as $product) {
                $repository->sync($product->firebase_id);
                $count++;
            }
        }, 'source_hash');
        $this->info('Identity projection refreshed: '.$count.' products. Product and offer records were preserved.');

        return self::SUCCESS;
    }
}
