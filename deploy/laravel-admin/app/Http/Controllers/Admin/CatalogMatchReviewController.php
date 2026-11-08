<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Support\CatalogMatching\MatchingRepository;
use App\Support\CatalogMatching\ProductComparator;
use App\Support\CatalogMatching\ProductIdentity;
use App\Support\DocumentStore;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CatalogMatchReviewController extends Controller
{
    public function __invoke(Request $request, string $id, MatchingRepository $repository, ProductIdentity $identities, ProductComparator $comparator, DocumentStore $documents): RedirectResponse
    {
        $input = $request->validate(['product_id' => ['required', 'string', 'max:400', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/D'], 'confirmed' => ['accepted']]);
        $review = DB::table('catalog_match_reviews')->where('listing_hash', $id)->where('status', 'pending')->first();
        abort_unless($review, 404);
        $capture = json_decode($review->capture, true, 512, JSON_THROW_ON_ERROR);
        $decision = json_decode($review->decision, true, 512, JSON_THROW_ON_ERROR);
        abort_unless(in_array($input['product_id'], array_column($decision['candidates'], 'product_id'), true), 422);
        $productPath = 'products/'.$input['product_id'];
        $productVersion = $documents->documents([$productPath])[0]['version'];
        $product = $repository->product($input['product_id']);
        abort_unless($product, 404);
        $comparison = $comparator->compare($product['identity'], $identities->make($capture));
        if ($comparison['conflicts'] !== []) {
            throw ValidationException::withMessages(['product_id' => 'Corrija as divergências antes de vincular: '.implode(' · ', $comparison['conflicts'])]);
        }
        $path = 'adminImportSources/'.$capture['source'].'-'.$repository->external($capture['source'], $capture['external_id']);
        $old = $documents->documents([$path])[0];
        abort_if($old['data'] && ($old['data']->productId ?? null) !== $input['product_id'], 409);
        $documents->commit([['path' => $path, 'operation' => 'set', 'data' => ['productId' => $input['product_id'], 'externalId' => $capture['external_id'], 'reviewDecisionId' => $review->decision_id, 'reviewedBy' => $request->user()->firebase_uid, 'updatedAt' => [DocumentStore::TIMESTAMP => now()->toISOString()]]]], [['path' => $path, 'version' => $old['version']], ['path' => $productPath, 'version' => $productVersion]]);
        $decision['manual_review'] = ['product_id' => $input['product_id'], 'actor' => $request->user()->firebase_uid, 'at' => now()->toISOString(), 'reason' => 'Fabricante, modelo e variantes conferidos pelo responsável'];
        DB::table('catalog_match_reviews')->where('listing_hash', $id)->update(['status' => 'approved', 'decision' => json_encode($decision, JSON_THROW_ON_ERROR), 'updated_at' => now()]);

        return redirect()->route('admin.module', 'integracoes')->with('status', 'Correspondência confirmada. Repita a coleta para salvar a oferta neste produto.');
    }
}
