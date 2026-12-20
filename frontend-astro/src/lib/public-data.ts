import { readFile } from 'node:fs/promises';
import { categoryNames, type Product } from '../../../lib/product-model';
import { purchaseOffers } from '../../../lib/product-offers';
import { withBlogCover } from '../../../lib/blog-covers';
import type { Article, BlogSummary } from '../../../lib/blog-public';
import type { WebStory } from '../../../lib/story-model';
import type { PriceHistoryPoint } from '../../../lib/price-history';
import type { CategorySettings } from '../../../lib/category-settings';

// Existing document adapters support both backends. Keep server credentials out
// of public env variables and use the same Go service identity for shared reads.
if (!process.env.LARAVEL_BACKEND_URL && (process.env.GO_BACKEND_URL)) process.env.LARAVEL_BACKEND_URL = process.env.GO_BACKEND_URL;
if (!process.env.LARAVEL_API_TOKEN && (process.env.GO_SERVICE_TOKEN)) process.env.LARAVEL_API_TOKEN = process.env.GO_SERVICE_TOKEN;
const previewFile = () => process.env.CATALOG_PREVIEW_FILE;
async function content(): Promise<{ histories?: Record<string,PriceHistoryPoint[]>; posts?: Article[]; stories?: WebStory[]; categories?: CategorySettings; brands?: {slug: string; name: string}[]; comparisons?: any[]; popularProducts?: any[] }> {
  const file = process.env.CONTENT_PREVIEW_FILE;
  return file ? JSON.parse(await readFile(file, 'utf8')) : {};
}
export async function getProducts(): Promise<Product[]> {
  const file = previewFile();
  if (file) return (JSON.parse(await readFile(file, 'utf8')) as Product[]).filter(p => purchaseOffers(p).length > 0);
  return (await import('../../../lib/server-catalog')).getServerProducts();
}
export async function getSettings(): Promise<CategorySettings> {
  if (!previewFile()) return (await import('../../../lib/server-public-data')).getServerCategorySettings();
  return (await content()).categories ?? { categories: Object.entries(categoryNames).map(([id, name], order) => ({ id, name, order, showOnHome: true })), homeLimit: 11 };
}
export async function getBrands() {
  if (!previewFile()) return (await import('../../../lib/server-catalog')).getServerBrands();
  const data = await content();
  return data.brands ?? [...new Set((await getProducts()).map(p => p.brand))].map(name => ({ name, slug: name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') }));
}
export async function getPosts(): Promise<BlogSummary[]> {
  if (!previewFile()) return (await import('../../../lib/blog-public')).getPosts();
  return ((await content()).posts ?? []).map(post => withBlogCover(post, 'https://comparacel.com.br'));
}
export async function getArticle(slug: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 140) return null;
  if (!previewFile()) return (await import('../../../lib/blog-public')).getArticle(slug);
  const post = (await content()).posts?.find(p => p.slug === slug);
  return post ? { post: withBlogCover(post, 'https://comparacel.com.br'), products: (await getProducts()).filter(p => (post as Article & { productIds?: string[] }).productIds?.includes(p.id)) } : null;
}
export async function getStories(): Promise<WebStory[]> {
  if (!previewFile()) return (await import('../../../lib/story-store')).listStories();
  const { isPublicStory } = await import('../../../lib/story-model');
  return ((await content()).stories ?? []).filter(isPublicStory);
}
export async function getStory(slug: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 140) return null;
  if (!previewFile()) return (await import('../../../lib/story-store')).readStory(slug);
  return (await getStories()).find(story => story.slug === slug) ?? null;
}
export async function getComparisons() {
  return previewFile() ? (await content()).comparisons ?? [] : (await import('../../../lib/server-rankings')).getComparisonRanking();
}
export async function getPopularProducts() {
  return previewFile() ? (await content()).popularProducts ?? [] : (await import('../../../lib/server-rankings')).getPopularProductRanking();
}

export async function getProductHistory(id:string):Promise<PriceHistoryPoint[]> {
 if(previewFile())return (await content()).histories?.[id]??[];
 return (await import('../../../lib/server-public-data')).getServerPriceHistory(id);
}
