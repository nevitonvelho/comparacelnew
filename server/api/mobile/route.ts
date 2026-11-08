import { ServerRequest, ServerResponse } from '@/lib/http';
import { getAdminDatabase } from '@/lib/firebase/admin';
import { readCategorySettings } from '@/lib/category-settings';
import { getServerPriceHistory } from '@/lib/server-public-data';
import { readServerProduct } from '@/lib/server-product';
import { readProductMetrics } from '@/lib/product-metrics-store';
const headers = { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' };
// Public, read-only data already visible on the website. No user records are exposed.
export async function GET(request: ServerRequest) {
  try {
    const db = getAdminDatabase();
    const id = request.urlInfo.searchParams.get('product');
    if (!id) return ServerResponse.json(await readCategorySettings(db), { headers });
    if (!/^[a-zA-Z0-9_-]{1,400}$/.test(id)) return ServerResponse.json({ error: 'Produto inválido.' }, { status: 400, headers });
    const product = await readServerProduct(id);
    if (!product || product.identityReviewRequired) return ServerResponse.json({ error: 'Produto indisponível.' }, { status: 404, headers });
    const [history, metrics] = await Promise.allSettled([
      getServerPriceHistory(product.id),
      readProductMetrics(db, product.id),
    ]);
    const points = history.status === 'fulfilled' ? history.value : [];
    const stores = [...new Set(points.map(point => point.storeId))];
    return ServerResponse.json({
      product,
      history: stores.flatMap(store => points.filter(point => point.storeId === store).slice(-120)),
      historyUnavailable: history.status === 'rejected', metrics: metrics.status === 'fulfilled' ? metrics.value : null,
    }, { headers });
  } catch { return ServerResponse.json({ error: 'Dados indisponíveis. Tente novamente.' }, { status: 503, headers }); }
}
