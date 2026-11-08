<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Support\Admin\AdminAccess;
use App\Support\Admin\CatalogRepository;
use App\Support\DocumentStore;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\View\View;

class ModuleController extends Controller
{
    public const MODULES = [
        'precos' => ['Preços para conferir', 'products.view'], 'blog' => ['Blog', 'blog.manage'], 'stories' => ['Web Stories', 'blog.manage'], 'seo' => ['SEO e desempenho', 'seo.manage'],
        'extensao' => ['Extensão e automação', 'import.manage'], 'importar' => ['Importar produtos', 'import.manage'],
        'integracoes' => ['Integrações e similaridade', 'products.view'], 'awin' => ['Awin e feeds de produtos', 'import.manage'],
        'categorias' => ['Categorias e home', 'categories.manage'], 'marcas' => ['Marcas', 'brands.manage'],
        'lojas' => ['Lojas', 'stores.manage'], 'atividade' => ['Atividade', 'audit.view'], 'usuarios' => ['Usuários e acessos', 'users.manage'],
    ];

    public function createBlog(): View
    {
        return view('admin.modules.blog-editor', ['title' => 'Novo artigo', 'slug' => '']);
    }

    public function editBlog(string $slug): View
    {
        abort_unless(strlen($slug) <= 140, 404);

        return view('admin.modules.blog-editor', ['title' => 'Editar artigo', 'slug' => $slug]);
    }

    public function createStory(): View
    {
        return view('admin.modules.stories-editor', ['title' => 'Novo Web Story', 'slug' => '']);
    }

    public function editStory(string $slug): View
    {
        abort_unless(strlen($slug) <= 140, 404);

        return view('admin.modules.stories-editor', ['title' => 'Editar Web Story', 'slug' => $slug]);
    }

    public function show(Request $request, string $module, AdminAccess $access, CatalogRepository $catalog): View
    {
        abort_unless(isset(self::MODULES[$module]), 404);
        abort_unless($access->allows($request->attributes->get('adminAccess'), self::MODULES[$module][1]), 403);
        $references = in_array($module, ['categorias', 'marcas', 'lojas'], true) ? $catalog->references(['categorias' => 'categories', 'marcas' => 'brands', 'lojas' => 'stores'][$module]) : [];

        $matchReviews = $module === 'integracoes' && Schema::hasTable('catalog_match_reviews') ? DB::table('catalog_match_reviews')->where('status', 'pending')->orderBy('created_at')->paginate(20, ['*'], 'reviews_page')->through(static fn ($row): array => ['id' => $row->listing_hash, 'capture' => json_decode($row->capture, true), 'decision' => json_decode($row->decision, true)]) : null;

        return view('admin.modules.'.$module, ['matchReviews' => $matchReviews, 'title' => self::MODULES[$module][0], 'references' => $references, 'homeLimit' => app(DocumentStore::class)->documents(['siteSettings/categories'])[0]['data']?->homeLimit ?? 12]);
    }
}
