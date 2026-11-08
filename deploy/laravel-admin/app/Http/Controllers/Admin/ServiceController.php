<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Support\Admin\AdminAccess;
use App\Support\Admin\ModuleApi;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ServiceController extends Controller
{
    public function __invoke(Request $request, string $path, ModuleApi $api, AdminAccess $access): Response
    {
        $permissions = ['products' => 'products.view', 'categories' => 'categories.manage', 'references' => null, 'dashboard' => null, 'users' => 'users.manage', 'extension' => 'import.manage', 'upload' => 'products.edit', 'catalog-search' => 'products.view', 'awin' => 'import.manage', 'blog' => 'blog.manage', 'stories' => 'blog.manage', 'seo' => 'seo.manage', 'import' => 'import.manage'];
        $module = explode('/', $path)[0];
        abort_if($path === 'seo/oauth/callback', 404);
        abort_unless(array_key_exists($module, $permissions) && $api->allowed('/api/admin/'.$path), 404);
        $staff = $request->attributes->get('adminAccess');
        if ($permissions[$module]) {
            abort_unless($access->allows($staff, $permissions[$module]), 403);
        }
        abort_if((int) $request->header('Content-Length', '0') > 6100000, 413);
        $upload = null;
        if ($path === 'upload') {
            $request->validate(['image' => ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'max:5120']]);
            $file = $request->file('image');
            $upload = ['path' => $file->getRealPath(), 'name' => $file->getClientOriginalName(), 'mime' => $file->getMimeType()];
        } elseif (! in_array($request->method(), ['GET', 'HEAD'], true)) {
            abort_unless($request->isJson(), 415);
            abort_if(strlen($request->getContent()) > 400000, 413);
        }
        $query = http_build_query($request->query());
        $response = $api->raw($request, $request->method(), '/api/admin/'.$path.($query ? '?'.$query : ''), $request->isJson() ? $request->json()->all() : null, $upload);

        return response($response->body(), $response->status())->header('Content-Type', 'application/json; charset=utf-8');
    }
}
