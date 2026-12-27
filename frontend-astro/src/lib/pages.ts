import { isRemovedProduct, removedProductDestination } from '../../../lib/removed-products';
import { getProducts, getSettings, getBrands, getPosts, getArticle, getStories, getComparisons, getPopularProducts, getProductHistory } from './public-data';
import { renderBlogContent } from '../../../lib/blog-render';
import { resolveProduct } from './product';
import { categoryNames, comparisonSlug, publicProductSlug, type Product } from '../../../lib/product-model';
import { categoryHeading, categoryPagePath, categoryProductPage } from '../../../lib/category-landing';
import { catalogListing, parseListingQuery, type ListingQuery } from '../../../lib/catalog-listing';
import { comparisonIndexable } from '../../../lib/comparison-quality';
import { MIN_BRAND_PRODUCTS, brandSearchable, productIndexable } from '../../../lib/product-indexing';
// Search Console paths decide which single-store pages stay indexed; preview builds have none.
const searchPaths = async () => preview() ? null : (await import('../../../lib/search-visibility')).readSearchPaths();
import { paginateBlogPosts, blogArchiveHref } from '../../../lib/blog-pagination';
import { breadcrumbs, productSchema, productDescription, uniqueProductSearchTitle, authoredProductTitle, authoredTitle, comparisonMetadata, pageMetadata, absoluteUrl, conciseTitle } from '../../../lib/seo';
import type { CategorySettings } from '../../../lib/category-settings';
import type { SeoFields } from '../../../lib/seo-workbench';
import type { PriceHistoryPoint } from '../../../lib/price-history';
import { saoPauloTimestamp } from '../../../lib/blog-dates';
import { productOverview } from '../../../lib/product-overview';
export type Page = { view: string; title: string; description: string; path?: string; noindex?: boolean; nofollow?: boolean; status?: number; redirect?: string; redirectStatus?: 307 | 308; products?: Product[]; settings?: CategorySettings; data?: any; schemas?: unknown[]; image?: string | null; imageAlt?: string; socialTitle?: string; article?: any; pagination?: {href: string; label: string; current?: boolean}[]; editorial?: {heading: string; paragraphs: string[]} };
function meta(title: string, description: string, path: string): Pick<Page, 'title' | 'description' | 'path'> {
  const metadata = pageMetadata(title, description, path);
  return { title: `${metadata.title} | Comparacel`, description, path };
}
const missing = (): Page => ({ view: 'error', title: 'Página não encontrada | Comparacel', description: 'Explore os produtos do Comparacel.', noindex: true, status: 404 });
// 410 tells search engines to drop the address; 404 makes them keep trying it.
const gone = (): Page => ({ ...missing(), title: 'Página removida | Comparacel', status: 410, data: { title: 'Este produto saiu do Comparacel', description: 'Veja outros modelos no catálogo e compare preços e fichas técnicas.' } });
export function unavailable(): Page { return { view: 'error', title: 'Página temporariamente indisponível | Comparacel', description: 'Tente novamente em instantes.', status: 503, noindex: true, data: { title: 'Não foi possível carregar a página', description: 'Tente novamente em instantes.' } }; }
const institutional: Record<string, [string, string]> = {
  sobre: ['Sobre o Comparacel', 'Conheça nossa proposta e como ajudamos você a comparar produtos antes de comprar.'],
  contato: ['Contato', 'Entre em contato com o Comparacel.'],
  'politica-de-privacidade': ['Política de privacidade', 'Saiba como o Comparacel trata seus dados pessoais.'],
  'politica-de-cookies': ['Política de cookies', 'Entenda como usamos cookies no Comparacel.'],
  'termos-de-uso': ['Termos de uso', 'Conheça as condições de uso do Comparacel.'],
  transparencia: ['Transparência e afiliados', 'Entenda os links de afiliados e a transparência do Comparacel.'],
};
const preview = () => Boolean(process.env.CATALOG_PREVIEW_FILE);
async function shell(): Promise<Pick<Page, 'products' | 'settings'>> {
  const [products, settings] = await Promise.all([getProducts(), getSettings()]);
  return { products, settings };
}
// Catalog views ship one page of cards and the facet counts; the filters call /api/catalog/list.
function browse(products: Product[], query: ListingQuery) {
  return { query, listing: catalogListing(products, query) };
}
export async function readPage(url: URL): Promise<Page> {
  const parts = url.pathname.replace(/\/$/, '').split('/').filter(Boolean);
  const [section, slug] = parts;
  const search = url.searchParams;
  if (section === 'admin' && parts.length === 1) return { ...missing(), redirect: '/', redirectStatus: 307 };
  if ((section === 'perfil' || section === 'comunidade') && parts.length === 2) return { ...missing(), redirect: '/comunidade', redirectStatus: 307 };
  if (parts.length === 1 && Object.hasOwn(institutional, section)) {
    const [title, description] = institutional[section];
    return { view: section, ...meta(title, description, `/${section}`) };
  }
  if (section === 'blog' && slug === 'sobre' && parts.length === 2) return { view: 'blog-about', ...meta('Sobre o blog e critérios editoriais', 'Como o Blog ComparaCel produz e revisa guias de compra e comparativos.', '/blog/sobre') };
  if (section === 'minha-conta' && parts.length === 1) return { view: 'account', ...meta('Minha conta', 'Acesse seus favoritos e suas comparações salvas no Comparacel.', '/minha-conta'), noindex: true, nofollow: true };
  if (section === 'blog' && parts.length === 1) {
    const posts = await getPosts();
    const category = search.get('categoria') || undefined;
    const rawPage = search.get('pagina') || undefined;
    const listing = paginateBlogPosts(posts, rawPage, category);
    if (!listing.valid) return missing();
    return { view: 'blog', title: listing.page > 1 ? `Artigos — página ${listing.page} | Blog ComparaCel` : 'Blog ComparaCel — escolha com mais clareza', description: 'Guias de compra e comparativos para entender as diferenças entre produtos e escolher com mais clareza.', path: blogArchiveHref(listing.page, category), noindex: !posts.length || Boolean(category), data: { allPosts: posts, search: { categoria: category, pagina: rawPage } } };
  }
  if (section === 'blog' && parts.length === 2) {
    const article = await getArticle(slug);
    if (!article) return missing();
    return { view: 'article', title: `${conciseTitle(article.post.title, 47)} | Blog ComparaCel`, description: article.post.description, path: `/blog/${article.post.slug}`, image: article.post.coverUrl, imageAlt: article.post.coverAlt, socialTitle: article.post.title, article: article.post, schemas: [{ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: article.post.title, description: article.post.description, datePublished: saoPauloTimestamp(article.post.publishAt), dateModified: saoPauloTimestamp(article.post.updatedAt || article.post.publishAt), author: { '@type': 'Person', name: article.post.author, url: absoluteUrl('/blog/sobre') }, publisher: { '@type': 'Organization', name: 'ComparaCel' }, mainEntityOfPage: absoluteUrl(`/blog/${article.post.slug}`), ...(article.post.coverUrl ? { image: article.post.coverUrl } : {}) }], data: { ...article, renderedIntroduction: renderBlogContent(article.post.introduction, article.post.introductionBlocks), renderedSections: article.post.sections.map(section => ({ ...section, renderedBody: renderBlogContent(section.body, section.blocks) })), allPosts: await getPosts() } };
  }
  if (section === 'stories' && parts.length === 1) return { view: 'stories', ...meta('Web Stories: dicas para escolher e comparar', 'Dicas visuais para escolher e comparar produtos antes de comprar.', '/stories'), data: { stories: await getStories() } };
  if (section === 'marcas' && parts.length === 1) return { view: 'brands', ...meta('Marcas', 'Explore as marcas do Comparacel e compare produtos, fichas técnicas e ofertas.', '/marcas'), data: { brands: await getBrands() } };
  if (section === 'marca' && parts.length === 2) {
    const brand = (await getBrands()).find(brand => brand.slug === slug);
    if (!brand) return missing();
    const visible = await searchPaths();
    const brandIndexable = brandSearchable(brand.slug) && (await getProducts()).filter(product => product.brand === brand.name && productIndexable(product, visible)).length >= MIN_BRAND_PRODUCTS;
    return { view: 'catalog', ...meta(`${brand.name}: produtos, modelos e preços`, `Veja os produtos ${brand.name} no Comparacel: modelos, fichas técnicas e preços nas lojas. Compare lado a lado antes de comprar.`, `/marca/${brand.slug}`), noindex: Boolean(search.toString()) || !brandIndexable, ...await (async () => { const catalog = await shell(); return { settings: catalog.settings, products: [], data: { defaultBrand: brand.name, ...browse(catalog.products!, { ...parseListingQuery(search), brands: [brand.name] }) } }; })(), schemas: [breadcrumbs([{ name: 'Início', path: '/' }, { name: 'Marcas', path: '/marcas' }, { name: brand.name, path: `/marca/${brand.slug}` }])] };
  }
  if (section === 'comunidade' && parts.length === 1) {
    const comparisons = await getComparisons();
    return { view: 'community', ...meta('Comparações de produtos: modelos e diferenças', 'Explore comparações reais entre celulares, notebooks, TVs e eletrodomésticos. Confira preços e diferenças dos produtos mais comparados.', '/comunidade'), data: { initial: { comparisons: comparisons.slice(0,24), total: comparisons.length, hasMore: comparisons.length > 24 } } };
  }
  if (section === 'mais-acessados' && parts.length === 1) return { view: 'popular', ...meta('Comparando celulares e mais: os 50 mais acessados', 'Está comparando celulares, TVs ou geladeiras? Veja os 50 produtos mais acessados no Comparacel, com preço e ficha técnica de cada um.', '/mais-acessados'), data: { products: await getPopularProducts() } };
  if (section === 'produto' && parts.length === 2) {
    const result = preview() ? await resolveProduct(slug) : await (async () => {
      const { readServerProduct, readMergedProductDestination } = await import('../../../lib/server-product');
      let product = await readServerProduct(slug);
      if (!product) { const id = await readMergedProductDestination(slug); if (id) product = await readServerProduct(id); }
      return product ? { product, redirected: publicProductSlug(product.id) !== slug } : null;
    })();
    if (!result) {
      const destination = removedProductDestination(slug);
      // Temporary: the page may come back when a store sells the product again.
      return destination ? { ...missing(), redirect: destination + url.search, redirectStatus: 307 } : isRemovedProduct(slug) ? gone() : missing();
    }
    const product = result.product;
    const path = `/produto/${publicProductSlug(product.id)}`;
    if (result.redirected) return { ...missing(), redirect: path, redirectStatus: 308 };
    let alternatives: Product[] = [], history: PriceHistoryPoint[] = [], historyUnavailable = false;
    if (!preview()) {
      alternatives = await (await import('../../../lib/server-comparison-candidates')).comparisonCandidates(product);
    }
    try { history = await getProductHistory(product.id); } catch { historyUnavailable = true; }
    const authored = product.identityReviewRequired ? null : authoredProductTitle(product, await getProducts());
    return { view: 'product', ...meta(product.identityReviewRequired ? 'Produto: identificação em revisão' : uniqueProductSearchTitle(product, await getProducts()), product.identityReviewRequired ? 'A identificação do modelo desta ficha está em revisão. Consulte outros produtos e compare modelos com identificação consistente.' : productDescription(product), path), ...(authored ? { title: authored } : {}), noindex: !productIndexable(product, await searchPaths()), image: product.imageUrl, imageAlt: product.imageAlt, data: { slug: product.id, product, alternatives, history, historyUnavailable, overview: productOverview(product, await getProducts(), history) }, products: [product, ...alternatives], schemas: [...(!product.identityReviewRequired ? [productSchema(product)] : []), breadcrumbs([{ name: 'Início', path: '/' }, { name: categoryNames[product.category] ?? 'Catálogo', path: `/${product.category}` }, { name: product.name, path }])] };
  }
  if (section === 'comparar' && parts.length <= 2) {
    const catalog = await shell();
    // The builder searches through /api/catalog/search; embedding the catalog made this page tens of megabytes.
    if (!slug) return { view: 'comparison', ...meta('Comparar produtos lado a lado: fichas e preços', 'Compare produtos lado a lado no Comparacel: escolha dois modelos e veja fichas técnicas, diferenças e preços nas lojas.', '/comparar'), settings: catalog.settings, products: [] };
    const ids = slug.split('-vs-');
    if (ids.length !== 2 || ids[0] === ids[1] || slug.length > 810 || !/^[a-z0-9-]+$/.test(slug)) return missing();
    const pair = preview() ? await Promise.all(ids.map(id => resolveProduct(id).then(result => result?.product))) : await (await import('../../../lib/server-catalog')).getComparisonPair(slug).then(pair => pair ? [pair.a, pair.b] : []);
    const [a, b] = pair;
    if (!a || !b || a.id === b.id || a.category !== b.category) {
      const removed = preview() ? [] : ids.filter(isRemovedProduct);
      if (!removed.length) return missing();
      const { readServerProduct } = await import('../../../lib/server-product');
      // A product recreated after the removal is still on the list: the catalog decides.
      return (await Promise.all(removed.map(id => readServerProduct(id)))).some(product => !product) ? gone() : missing();
    }
    const canonicalSlug = comparisonSlug([a.id, b.id]);
    if (slug !== canonicalSlug) return { ...missing(), redirect: `/comparar/${canonicalSlug}`, redirectStatus: 308 };
    let seo: SeoFields | null = null;
    if (!preview()) seo = await (await import('../../../lib/seo-content')).readComparisonSeo(`/comparar/${canonicalSlug}`);
    const metadata = comparisonMetadata(a,b,`/comparar/${canonicalSlug}`,seo?.metaDescription || `Compare ${a.name} e ${b.name}: diferenças verificáveis nas especificações cadastradas e ofertas das lojas.`);
    return { view: 'comparison', title: `${metadata.title} | Comparacel`, description: String(metadata.description), path: `/comparar/${canonicalSlug}`, image: a.imageUrl, imageAlt: a.imageAlt, noindex: !comparisonIndexable(a,b), products: [a,b], settings: catalog.settings, data: { slug: canonicalSlug, seo, initialPair: [a,b] }, schemas: [breadcrumbs([{ name: 'Início', path: '/' }, { name: 'Comparar produtos', path: '/comparar' }, { name: `${a.name} vs ${b.name}`, path: `/comparar/${canonicalSlug}` }]), { '@context': 'https://schema.org', '@type': 'ItemList', name: `${a.name} vs ${b.name}`, itemListElement: [a,b].map((product,index) => ({ '@type': 'ListItem', position: index+1, name: product.name, url: absoluteUrl(`/produto/${publicProductSlug(product.id)}`) })) }] };
  }
  if (section === 'catalogo' && parts.length === 1) {
    const catalog = await shell();
    const category = search.get('categoria') || undefined;
    const name = catalog.settings!.categories.find(item => item.id === category)?.name;
    const q = search.get('q') || '', store = search.get('loja') || '';
    if (name && !q && !store) { const rest = new URLSearchParams(search); rest.delete('categoria'); const tail = rest.toString(); return { ...missing(), redirect: `/${category}${tail ? '?' + tail : ''}`, redirectStatus: 308 }; }
    return { view: 'catalog', ...meta(name || 'Catálogo: compare celulares, monitores, TVs e mais', name ? `Compare ${name}: fichas técnicas, preços e ofertas no Comparacel.` : 'Veja todo o catálogo do Comparacel e compare celulares, notebooks, monitores, TVs e eletrodomésticos por ficha técnica e preço.', name ? `/${category}` : '/catalogo'), settings: catalog.settings, products: [], noindex: Boolean(q || store), data: { defaultCategory: name ? category : 'todas', defaultSearch: q, defaultStore: store, ...browse(catalog.products!, { ...parseListingQuery(search), q, category: name ? category : search.get('categoria') || '', stores: search.has('loja') ? parseListingQuery(search).stores : store ? [store] : [] }) } };
  }
  return missing();
}

export async function readCategoryPage(category: string, rawPage?: string, search = new URLSearchParams()): Promise<Page> {
  const catalog = await shell();
  const setting = catalog.settings!.categories.find(item => item.id === category), name = setting?.name;
  const validated = categoryProductPage(catalog.products!, category, rawPage);
  if (!name || !validated) return missing();
  // Filters in the URL (shared links) are applied on the server too; the path keeps the category.
  const browsed = browse(catalog.products!, { ...parseListingQuery(search), category, page: validated.page });
  const filteredView = ['q', 'marca', 'loja', 'min', 'max', 'lojas', 'ordem'].some(key => search.has(key));
  if (validated.page > browsed.listing.pages) return missing();
  const listing = browsed.listing;
  if (rawPage === '1') return { ...missing(), redirect: `/${category}`, redirectStatus: 308 };
  const heading = categoryHeading(category, name), path = categoryPagePath(category, listing.page);
  const neighbours = [...new Set([1, ...Array.from({length:5},(_,i) => listing.page+i-2), listing.pages])].filter(page => page>0 && page<=listing.pages).sort((a,b) => a-b);
  return { view: 'catalog', ...meta(listing.page > 1 ? `${name}: página ${listing.page} de produtos` : heading, category === 'celulares' ? 'Compare celulares por modelo, preços e especificações cadastradas de tela, câmeras, memória e bateria. Consulte versões e ofertas de cada loja.' : `Compare ${name}: modelos, especificações cadastradas e ofertas das lojas. Confira a versão e as condições antes de comprar.`, path), ...(listing.page === 1 && setting?.seoTitle ? { title: authoredTitle(setting.seoTitle) } : {}), ...(listing.page === 1 && setting?.seoDescription ? { description: setting.seoDescription } : {}), settings: catalog.settings, products: [], noindex: listing.total === 0 || filteredView, data: { defaultCategory: category, heading, ...browsed }, pagination: listing.pages > 1 ? neighbours.map(page => ({ href: categoryPagePath(category,page), label: String(page), current: page === listing.page })) : [], editorial: { heading: category === 'celulares' ? 'Como comparar celulares para o seu uso' : `Como comparar ${name.toLocaleLowerCase('pt-BR')}`, paragraphs: category === 'celulares' ? ['Comece pelos modelos e pela versão: capacidade de armazenamento, memória e conectividade podem mudar entre anúncios da mesma linha. Abra a ficha de cada celular e selecione dois produtos para comparar lado a lado.', 'Confira o tamanho e a resolução da tela, o processador, as câmeras e a bateria quando essas informações estiverem cadastradas. Mais megapixels ou uma bateria de maior capacidade, isoladamente, não comprovam melhor qualidade de foto ou maior autonomia.', 'O preço anunciado pode depender da forma de pagamento. Verifique disponibilidade, frete e condições na loja antes de concluir a compra.'] : ['Confira o modelo e a versão de cada oferta antes de comparar preços. As fichas mostram as informações cadastradas; capacidade, tamanho e voltagem podem variar entre versões da mesma linha.', 'O preço anunciado pode depender da forma de pagamento. Verifique disponibilidade, frete e condições na loja antes de concluir a compra.'] }, schemas: [breadcrumbs([{ name: 'Início', path: '/' }, { name, path }]), { '@context': 'https://schema.org', '@type': 'CollectionPage', name: heading, url: absoluteUrl(path), mainEntity: { '@type': 'ItemList', itemListElement: listing.products.map((product,index) => ({ '@type': 'ListItem', position: (listing.page-1)*24+index+1, name: product.name, url: absoluteUrl(`/produto/${publicProductSlug(product.id)}`) })) } }] };
}
