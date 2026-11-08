<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Support\Admin\CatalogRepository;
use Illuminate\Http\Request;
use Illuminate\View\View;

class DashboardController extends Controller
{
    public function __invoke(Request $request, CatalogRepository $catalog): View
    {
        return view('admin.dashboard', ['stats' => $catalog->dashboard(($request->attributes->get('adminAccess')['role'] ?? '') === 'administrator')]);
    }
}
