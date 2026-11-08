import 'server-only';
import { AdminError } from './admin-model';
import { searchCatalogIndex } from './catalog-search';
import { readServerProduct } from './server-product';
import { blogProductQuery, selectBlogProducts } from './blog-product-selection';
import { getServerCategorySettings } from './server-public-data';
import { purchaseOffers } from './product-offers';
import type { Product } from './product-model';

export async function readBlogProducts(ids: string[]): Promise<Product[]> {
  const products = await Promise.all(ids.map(id => readServerProduct(id)));
  if (products.some(product => !product)) throw new AdminError('Um produto selecionado não tem oferta ativa. Atualize a seleção.');
  return products as Product[];
}
export async function findBlogProducts(topic: string, keyword = '') {
  const query = blogProductQuery(topic, keyword);
  if (query.length < 2) throw new AdminError('Informe o tipo de produto ou uma palavra-chave mais específica.');
  const hits = await searchCatalogIndex({ text: query, activeOnly: true, limit: 30 });
  if (hits === null) throw new AdminError('A busca de produtos está indisponível. Tente novamente ou use os produtos já selecionados.', 503);
  const candidates = await Promise.all(hits.map(hit => readServerProduct(hit.id)));
  return { query, products: selectBlogProducts(candidates.filter((p): p is NonNullable<typeof p> => Boolean(p)), query, 8, `${topic} ${keyword}`) };
}
export function blogProductPreview(product: Product) {
  return { id: product.id, name: product.name, category: product.category, imageUrl: product.imageUrl, price: product.price, specCount: product.specs.length };
}


export async function blogProductCategories() {
  return (await getServerCategorySettings()).categories.map(({ id, name }) => ({ id, name }));
}
export async function browseBlogProducts(category: string, query: string) {
  const hits = await searchCatalogIndex({ text: query, category: category || undefined, activeOnly: true, limit: 30 });
  if (hits === null) throw new AdminError('A busca do catálogo está indisponível. Tente novamente.', 503);
  const products = await Promise.all(hits.map(hit => readServerProduct(hit.id)));
  return products.filter((product): product is Product => Boolean(product && (!category || product.category === category) && purchaseOffers(product).length));
}
