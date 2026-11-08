<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class CatalogMatchRequest extends FormRequest
{
    public function authorize(): bool
    {
        $secret = config('services.frontend.token');

        return is_string($secret) && strlen($secret) >= 32 && hash_equals($secret, (string) $this->bearerToken());
    }

    public function rules(): array
    {
        return [
            'purpose' => ['sometimes', 'in:product,offer,audit'],
            'target_product_id' => ['required_if:purpose,offer,audit', 'nullable', 'string', 'max:400', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/D'],
            'capture' => ['required', 'array:source,external_id,name,brand,category,specs,gtin,ean,upc,mpn,model,item_condition,visual'],
            'capture.visual' => ['sometimes', 'array:method,similarity,informative'],
            'capture.visual.method' => ['required_with:capture.visual', 'in:normalized_pixels_v1'],
            'capture.visual.similarity' => ['required_with:capture.visual', 'numeric', 'between:0,1'],
            'capture.visual.informative' => ['required_with:capture.visual', 'boolean'],
            'capture.source' => ['required', 'in:amazon,mercadolivre,magalu,shopee,kabum'],
            'capture.external_id' => ['required', 'string', 'max:160', 'regex:/^[a-zA-Z0-9_-]+$/D'],
            'capture.name' => ['required', 'string', 'max:300'],
            'capture.brand' => ['nullable', 'string', 'max:120'],
            'capture.category' => ['nullable', 'string', 'max:191'],
            'capture.specs' => ['sometimes', 'array', 'max:200'],
            'capture.specs.*' => ['array:name,value,value_text,display,value_number,unit,slug,keySlug'],
            'capture.specs.*.name' => ['required', 'string', 'max:200'],
            'capture.specs.*.value' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'capture.specs.*.value_text' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'capture.specs.*.display' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'capture.specs.*.value_number' => ['nullable', 'numeric'],
            'capture.specs.*.unit' => ['sometimes', 'nullable', 'string', 'max:30'],
            'capture.specs.*.slug' => ['sometimes', 'nullable', 'string', 'max:200'],
            'capture.specs.*.keySlug' => ['sometimes', 'nullable', 'string', 'max:200'],
            'capture.gtin' => ['nullable', 'string', 'max:30'], 'capture.ean' => ['nullable', 'string', 'max:30'], 'capture.upc' => ['nullable', 'string', 'max:30'],
            'capture.mpn' => ['nullable', 'string', 'max:120'], 'capture.model' => ['nullable', 'string', 'max:120'],
            'capture.item_condition' => ['sometimes', 'in:new,used,unknown'],
        ];
    }
}
