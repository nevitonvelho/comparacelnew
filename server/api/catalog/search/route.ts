import { readFile } from 'node:fs/promises';
import { ServerRequest, ServerResponse } from '@/lib/http';
import { getServerCatalogSummaries } from '@/lib/server-catalog';
import { publicProductSlug, type Product } from '@/lib/product-model';
import { purchaseOffers } from '@/lib/product-offers';

/** Light product search for the comparison builder, so the page never downloads the whole catalog. */
const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function result(product: Product) {
  const offers = purchaseOffers(product);
  return { id: product.id, slug: publicProductSlug(product.id), name: product.name, brand: product.brand, category: product.category, imageUrl: product.imageUrl, price: offers[0]?.price ?? product.price, stores: new Set(offers.map(offer => offer.store)).size };
}

export async function GET(request: ServerRequest) {
  const params = request.urlInfo.searchParams;
  const q = fold((params.get('q') ?? '').trim().slice(0, 120));
  const category = params.get('category') ?? '';
  const exclude = params.get('exclude') ?? '';
  const ids = (params.get('ids') ?? '').split(',').filter(Boolean).slice(0, 60);
  const limit = Math.min(Math.max(Number(params.get('limit')) || 8, 1), 20);
  if (category && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category)) return ServerResponse.json({ error: 'Categoria inválida.' }, { status: 400 });
  try {
    // Preview builds read the same fixture file as the Astro pages.
    const preview = process.env.CATALOG_PREVIEW_FILE;
    const source: Product[] = preview ? JSON.parse(await readFile(preview, 'utf8')) : await getServerCatalogSummaries();
    const catalog = source.filter(product => !product.identityReviewRequired);
    if (ids.length) {
      const found = ids.map(id => catalog.find(product => product.id === id || publicProductSlug(product.id) === id)).filter((product): product is Product => Boolean(product));
      return ServerResponse.json({ products: found.map(result) }, { headers: { 'Cache-Control': 'public, max-age=60' } });
    }
    const tokens = q.split(/\s+/).filter(token => token.length > 0);
    if (!tokens.length || q.length < 2) return ServerResponse.json({ products: [] }, { headers: { 'Cache-Control': 'public, max-age=60' } });
    const ranked: { product: Product; score: number }[] = [];
    for (const product of catalog) {
      if ((category && product.category !== category) || product.id === exclude) continue;
      const name = fold(product.name), brand = fold(product.brand || ''), text = name + ' ' + brand;
      if (!tokens.every(token => text.includes(token))) continue;
      const score = (name.startsWith(tokens[0]) ? 4 : 0) + (brand === tokens[0] ? 3 : 0) + (name.includes(q) ? 2 : 0) + Math.min(purchaseOffers(product).length, 5) * 0.3 - name.length / 400;
      ranked.push({ product, score });
    }
    ranked.sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name, 'pt-BR'));
    return ServerResponse.json({ products: ranked.slice(0, limit).map(row => result(row.product)), total: ranked.length }, { headers: { 'Cache-Control': 'public, max-age=60' } });
  } catch {
    return ServerResponse.json({ error: 'Busca indisponível.' }, { status: 503 });
  }
}
