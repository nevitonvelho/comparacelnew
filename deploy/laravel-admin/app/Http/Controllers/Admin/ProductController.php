<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ProductRequest;
use App\Support\Admin\CatalogRepository;
use App\Support\Admin\ModuleApi;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class ProductController extends Controller
{
    public function index(Request $request, CatalogRepository $catalog): View
    {
        $filters = $request->validate(['q' => ['nullable', 'string', 'max:200'], 'status' => ['nullable', 'in:active,draft'], 'category' => ['nullable', 'string', 'max:191']]);

        return view('admin.products', ['products' => $catalog->paginate($filters['q'] ?? '', $filters['status'] ?? '', $filters['category'] ?? ''), 'categories' => $catalog->references('categories')]);
    }

    public function create(CatalogRepository $catalog): View
    {
        return view('admin.product-full', ['product' => null, 'editable' => null, 'brands' => $catalog->references('brands'), 'categories' => $catalog->references('categories'), 'stores' => $catalog->references('stores')]);
    }

    public function lookup(Request $request, CatalogRepository $catalog): JsonResponse
    {
        $request->validate(['q' => ['nullable', 'string', 'max:200'], 'page' => ['nullable', 'integer', 'min:1']]);
        $query = $catalog->query()->select(['firebase_id as id', 'name']);
        if ($request->filled('q')) {
            $query->where('name', 'like', '%'.addcslashes($request->string('q')->toString(), '%_\\').'%');
        }

        return response()->json($query->orderBy('source_hash')->paginate(100)->withQueryString());
    }

    public function prices(CatalogRepository $catalog): JsonResponse
    {
        $rows = $catalog->query()->select(['firebase_id as id', 'name'])->selectRaw("JSON_EXTRACT(data, '$.offers') AS offers_json, JSON_UNQUOTE(JSON_EXTRACT(data, '$.updated_at')) AS updated_at")->orderBy('source_hash')->get();

        return response()->json(['products' => $rows->map(static function (object $row): array {
            $offers = json_decode($row->offers_json ?? '[]', true) ?: [];

            return ['id' => $row->id, 'name' => $row->name, 'updatedAt' => $row->updated_at, 'offers' => array_map(static fn (array $offer): array => ['id' => (string) ($offer['id'] ?? ''), 'storeName' => $offer['storeName'] ?? $offer['storeId'] ?? 'Loja', 'url' => $offer['url'] ?? '', 'price' => isset($offer['priceCents']) ? $offer['priceCents'] / 100 : null, 'priceUpdatedAt' => $offer['priceCheckedAt'] ?? null, 'available' => ($offer['is_available'] ?? false) === true], $offers)];
        })]);
    }

    public function data(string $id, CatalogRepository $catalog): JsonResponse
    {
        return response()->json($catalog->editable($catalog->find($id)));
    }

    public function references(CatalogRepository $catalog): JsonResponse
    {
        return response()->json(['categories' => $catalog->references('categories'), 'brands' => $catalog->references('brands'), 'stores' => $catalog->references('stores')]);
    }

    public function edit(string $id, CatalogRepository $catalog): View
    {
        return view('admin.product-full', ['product' => $catalog->find($id), 'editable' => $catalog->editable($catalog->find($id)), 'stores' => $catalog->references('stores'), 'brands' => $catalog->references('brands'), 'categories' => $catalog->references('categories')]);
    }

    public function update(ProductRequest $request, string $id, CatalogRepository $catalog, ModuleApi $api): RedirectResponse
    {
        $product = $catalog->find($id);
        abort_if($product['version'] !== $request->validated('version'), 409, 'Este produto mudou. Reabra a ficha antes de salvar.');
        // The existing service preserves offers/specifications, curation, audit and search synchronization.
        $existing = $catalog->editable($product);
        abort_if((int) $existing['revision'] !== (int) $request->validated('revision'), 409, 'Este produto mudou. Reabra a ficha antes de salvar.');
        $values = $request->safe()->except(['version']);
        $values['isActive'] = $request->boolean('isActive');
        $values['overallScore'] = (float) $values['overallScore'];
        $values['revision'] = (int) $values['revision'];
        foreach (['description', 'imageUrl', 'metaTitle', 'metaDescription'] as $field) {
            $values[$field] = $values[$field] ?? '';
        }
        $api->call($request, 'PATCH', '/api/admin/products/'.$id, array_replace($existing, $values));

        return redirect()->route('admin.products.edit', $id)->with('status', 'Produto salvo e catálogo atualizado.');
    }
}
