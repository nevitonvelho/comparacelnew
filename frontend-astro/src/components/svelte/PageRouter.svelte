<script lang="ts">
 import PageView from './PageView.svelte';import Rankings from './Rankings.svelte';import ProductDetail from './ProductDetail.svelte';import Comparison from './Comparison.svelte';import Institutional from './Institutional.svelte';import Blog from './Blog.svelte';import BlogAbout from './BlogAbout.svelte';import Stories from './Stories.svelte';import MobileLogin from './MobileLogin.svelte';
 export let page:any;export let search='';
</script>
{#if ['catalog','account','brands'].includes(page.view)}<PageView view={page.view} data={page.data||{}} products={page.products} settings={page.settings} pagination={page.pagination} editorial={page.editorial} {search} />
{:else if ['community','popular'].includes(page.view)}<Rankings view={page.view} data={page.data||{}} />
{:else if page.view==='product'}<ProductDetail data={page.data||{}} />
{:else if page.view==='comparison'}<Comparison data={page.data||{}} products={page.products} />
{:else if ['sobre','contato','politica-de-privacidade','politica-de-cookies','termos-de-uso','transparencia'].includes(page.view)}<Institutional view={page.view} title={page.title.replace(/ \| Comparacel$/,'')} description={page.description} />
{:else if ['blog','article'].includes(page.view)}<Blog view={page.view} data={page.data||{}} />
{:else if page.view==='blog-about'}<BlogAbout />
{:else if page.view==='stories'}<Stories data={page.data||{}} />
{:else if page.view==='mobile'}<MobileLogin data={page.data||{}} />
{:else}<main id="conteudo" class="container migrated-page"><section class="empty-state"><h1>{page.data?.title||'Página não encontrada'}</h1><p>{page.data?.description||'Explore o catálogo para continuar.'}</p><a class="btn btn-primary" href="/catalogo">Ver catálogo</a></section></main>{/if}
