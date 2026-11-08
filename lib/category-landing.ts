import type { Product } from './product-model';
export const CATEGORY_PAGE_SIZE = 24;
export function categoryPagePath(category: string, page = 1) {
  return `/${category}${page > 1 ? `/pagina/${page}` : ''}`;
}
export function categoryProductPage(products: Product[], category: string, rawPage?: string | string[]) {
  if (Array.isArray(rawPage) || rawPage !== undefined && !/^[1-9]\d{0,5}$/.test(rawPage)) return null;
  const page = Number(rawPage ?? 1);
  const items = products.filter(product => product.category === category).sort((a,b) => a.name.localeCompare(b.name,'pt-BR') || a.id.localeCompare(b.id));
  const pages = Math.max(1, Math.ceil(items.length / CATEGORY_PAGE_SIZE));
  if (page > pages) return null;
  return { page, pages, total: items.length, products: items.slice((page-1)*CATEGORY_PAGE_SIZE,page*CATEGORY_PAGE_SIZE) };
}
export function categoryHeading(category: string, name: string) {
  return category === 'celulares' ? 'Comparar celulares: preços e fichas técnicas' : `${name}: preços e fichas técnicas`;
}
