from pathlib import Path
import re
source=Path('deploy/laravel-admin/resources/views/admin/modules')
target=Path('backend-go/internal/adminui/templates')
for p in source.glob('*.blade.php'):
 if p.stem.startswith('integracoes'):continue
 text=p.read_text();text=re.sub(r"^@extends\('admin.layout'\)\n@section\('title',.*?\)\n@section\('content'\)\n?",'',text);text=text.replace('@endsection','')
 replacements={"{{ $title }}":"{{.Title}}","{{ $slug ?? '' }}":"{{.Slug}}","{{ config('admin.frontend_url') }}":"{{.Frontend}}","{{ $homeLimit }}":"{{.HomeLimit}}","@foreach($references as $item)":"{{range .References}}","@endforeach":"{{end}}","{{ $item['name'] ?? $item['id'] }}":"{{coalesce .name .id}}","{{ $item['slug'] ?? $item['id'] }}":"{{coalesce .slug .id}}","{{ $item['homeOrder'] ?? 100 }}":"{{coalesce .homeOrder 100}}","{{ $item['representativeProductId'] ?? '' }}":"{{coalesce .representativeProductId \"\"}}","@checked($item['showOnHome'] ?? true)":"{{if coalesce .showOnHome true}}checked{{end}}","@if(request()->attributes->get('adminAccess')['role']==='administrator')":"{{if eq .Access.Role \"administrator\"}}","@if(in_array('products.edit',request()->attributes->get('adminAccess')['permissions'] ?? [],true))":"{{if .Access.Allows \"products.edit\"}}","@endif":"{{end}}"}
 for old,new in replacements.items():text=text.replace(old,new)
 text=re.sub(r"\{\{ route\('admin.module',\s*'([^']+)'\) \}\}",lambda m:'/painel/'+m[1],text)
 text=text.replace("{{ route('admin.blog.create') }}",'/painel/blog/novo').replace("{{ route('admin.stories.create') }}",'/painel/stories/novo')
 if re.search(r'@(?:if|endif|foreach|section|extends|include)|\$[a-zA-Z_]',text):raise RuntimeError('Unconverted template: '+str(p))
 (target/(p.name.replace('.blade.php','.gohtml'))).write_text(text)
