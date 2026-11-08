<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class ProductRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'revision' => ['required', 'integer', 'min:0'],
            'version' => ['required', 'string', 'size:64'],
            'name' => ['required', 'string', 'max:300'],
            'description' => ['nullable', 'string', 'max:50000'],
            'brandId' => ['required', 'string', 'max:400'],
            'category' => ['required', 'string', 'max:400'],
            'imageUrl' => ['nullable', 'url:http,https', 'max:2000'],
            'overallScore' => ['required', 'numeric', 'min:0', 'max:10'],
            'metaTitle' => ['nullable', 'string', 'max:70'],
            'metaDescription' => ['nullable', 'string', 'max:160'],
            'isActive' => ['required', 'boolean'],
        ];
    }
}
