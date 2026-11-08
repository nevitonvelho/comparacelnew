export const BLOG_PAGE_SIZE = 6;
export function blogArchiveHref(page = 1, category?: string) {
  const params = new URLSearchParams();
  if (category) params.set('categoria', category);
  if (page > 1) params.set('pagina', String(page));
  return `/blog${params.size ? `?${params}` : ''}`;
}
export function paginateBlogPosts<T extends { category: string }>(posts: T[], rawPage?: string, category?: string) {
  const page = typeof rawPage === 'string' && /^[1-9]\d{0,5}$/.test(rawPage) ? Number(rawPage) : 1;
  const filtered = category ? posts.filter(post => post.category === category) : posts;
  const latest = !category ? filtered[0] : undefined;
  const archive = latest ? filtered.slice(1) : filtered;
  const totalPages = Math.max(1, Math.ceil(archive.length / BLOG_PAGE_SIZE));
  return { page, totalPages, total: filtered.length, featured: page === 1 ? latest : undefined, posts: archive.slice((page - 1) * BLOG_PAGE_SIZE, page * BLOG_PAGE_SIZE), valid: page <= totalPages };
}
