import { readFile } from 'node:fs/promises';
import { productFromData, PUBLIC_PRODUCT_FIELDS } from '../../../lib/product-data';
import { publicProductSlug, type Product } from '../../../lib/product-model';

type Document = { path: string; data: Record<string, unknown> | null };
async function request(action: 'get' | 'query', body: unknown): Promise<Document[]> {
  const origin = process.env.GO_BACKEND_URL;
  const token = process.env.GO_SERVICE_TOKEN;
  if (!origin || !token) throw new Error('Product backend is not configured');
  const url = new URL(`/api/v1/internal/${action}`, origin);
  if (url.username || url.password || !['https:', 'http:'].includes(url.protocol) ||
    url.protocol === 'http:' && !['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error('Invalid product backend');
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Product temporarily unavailable');
  const result = await response.json();
  if (!Array.isArray(result.documents)) throw new Error('Invalid product response');
  return result.documents;
}

export async function resolveProduct(slug: string): Promise<{ product: Product; redirected: boolean } | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 400) return null;
  const fixture = process.env.CATALOG_PREVIEW_FILE;
  if (fixture) {
    const products: Product[] = JSON.parse(await readFile(fixture, 'utf8'));
    const product = products.find(p => p.id === slug || publicProductSlug(p.id) === slug || p.aliases?.includes(slug));
    return product ? { product, redirected: publicProductSlug(product.id) !== slug } : null;
  }
  let current = slug;
  const visited = new Set<string>();
  for (let step = 0; step < 10; step++) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(current) || current.length > 400 || visited.has(current)) return null;
    visited.add(current);
    let [document] = await request('get', { paths: [`products/${current}`], fields: [...PUBLIC_PRODUCT_FIELDS, 'mergedInto'] });
    // Existing public shortened IDs are hashes of the immutable document ID.
    // Resolve them without requiring a currently available offer or image.
    if (!document?.data && /-p-[a-f0-9]{12}$/.test(current)) {
      let after: string | undefined;
      do {
        const batch = await request('query', { collection: 'products', limit: 100, after,
          filters: [{ field: 'isActive', operator: '==', value: true }], fields: ['isActive'] });
        const match = batch.find(doc => publicProductSlug(doc.path.split('/').at(-1)!) === current);
        if (match) {
          [document] = await request('get', { paths: [match.path], fields: [...PUBLIC_PRODUCT_FIELDS, 'mergedInto'] });
          break;
        }
        if (batch.length < 100) break;
        const next = batch.at(-1)!.path.split('/').at(-1)!;
        if (!next || next === after) throw new Error('Invalid product cursor');
        after = next;
      } while (true);
    }
    if (!document?.data) return null;
    if (typeof document.data.mergedInto === 'string') { current = document.data.mergedInto; continue; }
    if (document.data.isActive !== true) return null;
    const product = productFromData(document.path.split('/').at(-1)!, document.data);
    return { product, redirected: publicProductSlug(product.id) !== slug };
  }
  return null;
}
