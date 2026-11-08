import type { Product } from './product-model';
// Only detail and comparison pages need full specifications/editorial content.
export function catalogSummary(product: Product): Product {
  return {
    id: product.id, aliases: product.aliases, name: product.name, brand: product.brand, category: product.category,
    score: product.score, price: product.price, imageUrl: product.imageUrl,
    imageAlt: product.imageAlt, label: product.label, updatedAt: product.updatedAt,
    specs: [], specCount: product.specCount ?? product.specs.length,
    offers: product.offers, highlights: product.highlights.filter(item => item.kind === 'pro').slice(0, 2),
  };
}

// Bootstrap enough cards for server rendering; do not serialize the entire
// catalogue into every page and every RSC segment cache entry.
export function catalogPreview(products: Product[], perCategory = 6): Product[] {
  const ids = new Set<string>();
  const counts = new Map<string, number>();
  const editorial = [...products].sort((a,b) => {
    const scoreA=Number(a.score.replace(',','.')) || 0;
    const scoreB=Number(b.score.replace(',','.')) || 0;
    return scoreB-scoreA || (b.specCount ?? b.specs.length)-(a.specCount ?? a.specs.length);
  }).slice(0,12);
  for(const product of editorial)ids.add(product.id);
  for(const product of products){
    const count=counts.get(product.category) || 0;
    if(count>=perCategory)continue;
    ids.add(product.id);counts.set(product.category,count+1);
  }
  return products.filter(product=>ids.has(product.id));
}
