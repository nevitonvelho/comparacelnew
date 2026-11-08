import type { APIRoute } from 'astro';
import { getStories } from '../../lib/public-data';
import { siteOrigin } from '../../lib/catalog';
import { sitemapResponse } from '../../lib/xml';
export const GET: APIRoute = async () => {
  try { return sitemapResponse((await getStories()).map(story => ({ url: new URL(`/stories/${story.slug}`, siteOrigin).href, lastModified: story.updatedAt }))); }
  catch { return new Response('Sitemap temporariamente indisponível.', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
};
