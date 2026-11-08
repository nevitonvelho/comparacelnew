import { defineMiddleware } from 'astro:middleware';
import { publicProductSlug, comparisonSlug } from '../../lib/product-model';
export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, search } = context.url;
  if (['GET', 'HEAD'].includes(context.request.method)) {
    const params = context.url.searchParams;
    const category = params.get('categoria');
    if (pathname === '/catalogo' && category && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category) && !params.get('q') && !params.get('loja')) {
      const remaining = new URLSearchParams(params); remaining.delete('categoria');
      return context.redirect(`/${category}${remaining.size ? '?' + remaining : ''}`, 308);
    }
    if (pathname === '/celulares' && params.has('page')) {
      const values = params.getAll('page'), page = values.length === 1 ? values[0] : '';
      const target = page === '1' ? '/celulares' : `/celulares/pagina/${/^[1-9]\d{0,5}$/.test(page) ? page : 'invalid'}`;
      const remaining = new URLSearchParams(params); remaining.delete('page');
      return context.redirect(target + (remaining.size ? '?' + remaining : ''), 308);
    }
    const pair = pathname.match(/^\/comparar\/([a-z0-9-]{1,810})$/)?.[1];
    const ids = pair?.split('-vs-');
    if (ids?.length === 2 && ids[0] !== ids[1] && pair !== comparisonSlug(ids)) return context.redirect(`/comparar/${comparisonSlug(ids)}${search}`, 308);
    const id = pathname.match(/^\/produto\/([a-z0-9-]{85,400})$/)?.[1];
    if (id && publicProductSlug(id) !== id) return context.redirect(`/produto/${publicProductSlug(id)}${search}`, 308);
  }
  if (pathname.length > 1 && pathname.endsWith('/') && !pathname.startsWith('/api/')) return context.redirect(pathname.replace(/\/+$/, '') + search, 308);
  const response = await next();
  response.headers.set('X-Content-Type-Options', 'nosniff');
  if ((process.env.PREVIEW_MODE || import.meta.env.PREVIEW_MODE) !== 'false') response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
});
