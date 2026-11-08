import type { APIRoute } from 'astro';
import { getProducts, getSettings, getPosts, getStories, getBrands, getComparisons } from '../lib/public-data';
import { sitemapResponse } from '../lib/xml';
import { siteOrigin } from '../lib/catalog';
import { publicProductSlug } from '../../../lib/product-model';
import { institutionalPages } from '../../../lib/institutional';
import { productModifiedAt } from '../../../lib/seo';
import { categoryPagePath } from '../../../lib/category-landing';
export const GET: APIRoute = async () => {
  try {
    if (!(process.env.CATALOG_PREVIEW_FILE)) {
      const entries = await (await import('../../../lib/public-sitemap')).default();
      // The original Next serializer required preescaped image URLs. This XML
      // serializer escapes once for both text URLs and image locations.
      return sitemapResponse(entries.map(entry => ({ ...entry, images: entry.images?.map(url => url.replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'")) })));
    }
    const [products, settings, posts, stories, brands, comparisons] = await Promise.all([getProducts(), getSettings(), getPosts(), getStories(), getBrands(), getComparisons()]);
    const paths = new Set(['/', '/catalogo', '/comparar', '/comunidade', '/mais-acessados', '/marcas', '/blog', '/blog/sobre', '/stories', ...institutionalPages.map(page => page.path)]);
    for (const category of settings.categories) {
      const pages = Math.ceil(products.filter(p => p.category === category.id).length / 24);
      for (let page = 1; page <= pages; page++) paths.add(categoryPagePath(category.id,page));
    }
    for (const brand of brands) paths.add(`/marca/${brand.slug}`);
    for (const comparison of comparisons) if (comparison.slug) paths.add(`/comparar/${comparison.slug}`);
    const entries: {url: string; lastModified?: string; images?: string[]}[] = [...paths].map(path => ({ url: new URL(path, siteOrigin).href }));
    for (const p of products) entries.push({ url: new URL(`/produto/${publicProductSlug(p.id)}`, siteOrigin).href, lastModified: productModifiedAt(p), images: p.imageUrl ? [p.imageUrl] : [] });
    for (const p of posts) entries.push({ url: new URL(`/blog/${p.slug}`, siteOrigin).href, lastModified: p.updatedAt });
    for (const s of stories) entries.push({ url: new URL(`/stories/${s.slug}`, siteOrigin).href, lastModified: s.updatedAt });
    return sitemapResponse(entries);
  } catch { return new Response('Sitemap temporariamente indisponível.', { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } }); }
};
