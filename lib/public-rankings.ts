import { comparisonSlug, type Product } from './product-model';
export type RankedProduct = Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'imageUrl' | 'price'>;
export type ComparisonActivity = { id: string; productIds: string[]; views: number; updatedAt: number };
export type RankedComparison = { id: string; productIds: string[]; products: RankedProduct[]; category: string; views: number; updatedAt: number };
export type ProductVisits = { id: string; views: number };
export type PopularProduct = { product: RankedProduct; views: number; rank: number };
export function rankingProduct(product: Product): RankedProduct {
  const { id, name, brand, category, imageUrl, price } = product;
  return { id, name, brand, category, imageUrl, price };
}
function catalogIndex(products: Product[]) {
  const index = new Map(products.map(product => [product.id, product]));
  for (const product of products) for (const alias of product.aliases ?? []) if (!index.has(alias)) index.set(alias, product);
  return index;
}
export function comparisonRanking(rows: ComparisonActivity[], catalog: Product[]): RankedComparison[] {
  const index = catalogIndex(catalog), pairs = new Map<string, RankedComparison>();
  for (const row of rows) {
    if (!Number.isFinite(row.views) || row.views <= 0 || row.productIds.length !== 2) continue;
    const a = index.get(row.productIds[0]), b = index.get(row.productIds[1]);
    if (!a || !b || a.id === b.id || a.category !== b.category) continue;
    const products = [a, b].sort((a, b) => a.id.localeCompare(b.id)), ids = products.map(product => product.id), id = comparisonSlug(ids);
    const previous = pairs.get(id);
    pairs.set(id, { id, productIds: ids, products: products.map(rankingProduct), category: a.category, views: (previous?.views ?? 0) + row.views, updatedAt: Math.max(previous?.updatedAt ?? 0, row.updatedAt || 0) });
  }
  return [...pairs.values()].sort((a, b) => b.views - a.views || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}
export function productRanking(rows: ProductVisits[], catalog: Product[], maximum = 50): PopularProduct[] {
  const index = catalogIndex(catalog), counts = new Map<string, { product: RankedProduct; views: number }>();
  for (const row of rows) {
    const product = index.get(row.id);
    if (!product || !Number.isFinite(row.views) || row.views <= 0) continue;
    counts.set(product.id, { product: rankingProduct(product), views: (counts.get(product.id)?.views ?? 0) + row.views });
  }
  return [...counts.values()].sort((a, b) => b.views - a.views || a.product.id.localeCompare(b.product.id)).slice(0, maximum).map((item, index) => ({ ...item, rank: index + 1 }));
}
