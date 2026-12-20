// Single source of truth for the Cache-Control of rendered pages.
//
// Public pages produce the same HTML for every visitor: the React header renders the same
// signed-out markup, session state is read only in the browser (ui/store.ts), the
// middleware never reads cookies, and no page emits Set-Cookie. That is what makes
// them safe for a shared cache. Views are allowlisted rather than denylisted so a
// new personalised view is uncacheable until someone states otherwise here.
const SHARED_CACHE_VIEWS = new Set([
  'home', 'catalog', 'product', 'comparison', 'brands', 'popular', 'community',
  'blog', 'article', 'blog-about', 'stories',
  'sobre', 'contato', 'politica-de-privacidade', 'politica-de-cookies',
  'termos-de-uso', 'transparencia', 'grupo',
]);

// Browsers always revalidate; the shared cache in front of the app answers repeat
// hits for a minute and may serve stale content for five more while it refreshes.
export const SHARED_CACHE = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';
export const NO_STORE = 'private, no-store';

function previewMode() {
  // import.meta.env only exists under Vite; reading it defensively keeps this
  // module importable from plain Node, which is how its tests run.
  const fromVite = (import.meta as { env?: Record<string, string | undefined> }).env?.PREVIEW_MODE;
  return (process.env.PREVIEW_MODE || fromVite) !== 'false';
}

export function pageCacheControl(page: { view?: string; status?: number; noindex?: boolean }) {
  // Preview builds are noindex and must not reach a shared cache. Errors and the
  // 503 fallback stay uncacheable so an outage never gets pinned for a minute.
  if (previewMode() || (page.status ?? 200) >= 400 || page.noindex) return NO_STORE;
  return page.view && SHARED_CACHE_VIEWS.has(page.view) ? SHARED_CACHE : NO_STORE;
}
