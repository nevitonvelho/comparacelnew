<?php

namespace App\Http\Controllers;

use App\Http\Requests\CatalogMatchRequest;
use App\Support\CatalogMatching\AwinIdentity;
use App\Support\CatalogMatching\MatchingRepository;
use App\Support\CatalogMatching\ProductMatchingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CatalogMatchController extends Controller
{
    public function awin(Request $request, MatchingRepository $products, AwinIdentity $identity): JsonResponse
    {
        $secret = config('services.frontend.token');
        abort_unless(is_string($secret) && strlen($secret) >= 32 && hash_equals($secret, (string) $request->bearerToken()), 401);
        abort_if(strlen($request->getContent()) > 300000, 413);
        $input = $request->validate([
            'checks' => ['required', 'array', 'min:1', 'max:100'],
            'checks.*' => ['required', 'array:key,product_id,capture'],
            'checks.*.key' => ['required', 'string', 'max:160', 'distinct'],
            'checks.*.product_id' => ['required', 'string', 'max:400', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/D'],
            'checks.*.capture' => ['required', 'array:name,brand,ean,mpn,model'],
            'checks.*.capture.name' => ['required', 'string', 'max:300'],
            'checks.*.capture.brand' => ['nullable', 'string', 'max:120'],
            'checks.*.capture.ean' => ['nullable', 'string', 'max:50'],
            'checks.*.capture.mpn' => ['nullable', 'string', 'max:100'],
            'checks.*.capture.model' => ['nullable', 'string', 'max:100'],
        ]);
        $decisions = [];
        foreach ($input['checks'] as $check) {
            $product = $products->product($check['product_id']);
            $result = $product ? $identity->compare($product['data'], $check['capture'], (int) config('catalog_matching.safe_score', 80)) : [
                'exact' => false, 'reasons' => [], 'conflicts' => ['Ficha de destino não encontrada'], 'unknown' => [],
            ];
            $decisions[] = ['key' => $check['key'], 'product_id' => $check['product_id'],
                'revision' => (int) ($product['data']['adminRevision'] ?? 0), ...$result];
        }

        return response()->json(['decisions' => $decisions])->header('Cache-Control', 'no-store, private');
    }

    public function __invoke(CatalogMatchRequest $request, ProductMatchingService $matching): JsonResponse
    {
        abort_if(strlen($request->getContent()) > 600000, 413);
        $input = $request->validated();

        return response()->json($matching->decide($input['capture'], $input['target_product_id'] ?? null, $input['purpose'] ?? 'product'))->header('Cache-Control', 'no-store, private');
    }

    public function reviews(Request $request): JsonResponse
    {
        $secret = config('services.frontend.token');
        abort_unless(is_string($secret) && strlen($secret) >= 32 && hash_equals($secret, (string) $request->bearerToken()), 401);
        $rows = DB::table('catalog_match_reviews')->where('status', 'pending')->orderBy('created_at')->paginate(25);
        $rows->through(static fn ($row): array => ['id' => $row->listing_hash, 'decision_id' => $row->decision_id, 'capture' => json_decode($row->capture, true), 'decision' => json_decode($row->decision, true), 'updated_at' => $row->updated_at]);

        return response()->json($rows)->header('Cache-Control', 'no-store, private');
    }
}
