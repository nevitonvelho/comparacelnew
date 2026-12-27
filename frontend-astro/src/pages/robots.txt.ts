import type { APIRoute } from 'astro';
import { siteOrigin } from '../lib/catalog';
export const GET: APIRoute = () => {
  const preview = (process.env.PREVIEW_MODE || import.meta.env.PREVIEW_MODE) !== 'false';
  return new Response(preview ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /minha-conta\nDisallow: /perfil/\nDisallow: /blog/wp-admin/\nAllow: /blog/wp-admin/admin-ajax.php\nSitemap: ${new URL('/sitemap.xml', siteOrigin).href}\nSitemap: ${new URL('/blog/sitemap_index.xml', siteOrigin).href}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
