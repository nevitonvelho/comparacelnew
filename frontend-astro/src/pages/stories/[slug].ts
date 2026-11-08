import type { APIRoute } from 'astro';
import { getStory } from '../../lib/public-data';
import { renderStory } from '../../../../lib/story-html';
export const GET: APIRoute = async ({ params }) => {
  try {
    const story = await getStory(params.slug || '');
    if (!story) return new Response('Story não encontrado.', { status: 404, headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } });
    const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if ((process.env.PREVIEW_MODE || import.meta.env.PREVIEW_MODE) !== 'false') headers.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(renderStory(story), { headers });
  } catch { return new Response('Story temporariamente indisponível.', { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } }); }
};
