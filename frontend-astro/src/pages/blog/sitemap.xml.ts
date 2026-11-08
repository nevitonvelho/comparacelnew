import type { APIRoute } from 'astro';
import { getPosts } from '../../lib/public-data';
import { siteOrigin } from '../../lib/catalog';
import { sitemapResponse } from '../../lib/xml';
export const GET: APIRoute = async () => {
  try { return sitemapResponse([{ url: new URL('/blog',siteOrigin).href }, { url: new URL('/blog/sobre',siteOrigin).href }, ...(await getPosts()).map(post => ({ url: new URL(`/blog/${post.slug}`, siteOrigin).href, lastModified: post.updatedAt }))]); }
  catch { return new Response('Sitemap temporariamente indisponível.', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
};
