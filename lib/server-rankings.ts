import 'server-only';
import { unstable_cache } from '@/lib/server-cache';
import { getAdminDatabase } from './firebase/admin';
import { getServerCatalogSummaries } from './server-catalog';
import { getServerPopularComparisons } from './server-metrics';
import { comparisonRanking, productRanking } from './public-rankings';
const lifetimeVisits = unstable_cache(async (kind: 'product' | 'comparison') => {
  const snapshot = await getAdminDatabase().collection('pageStats').where('__name__', '>=', `${kind}:`).where('__name__', '<', `${kind};`).select('views', 'updatedAt').get();
  return snapshot.docs.map(document => ({ id: document.id.slice(kind.length + 1), views: Number(document.data().views) || 0, updatedAt: Number(document.data().updatedAt?.toMillis?.()) || 0 }));
}, ['public-lifetime-rankings-v1'], { revalidate: 60 });
export async function getComparisonRanking(period: 'all' | '7d' = 'all') {
  const [catalog, rows] = await Promise.all([getServerCatalogSummaries(), period === '7d' ? getServerPopularComparisons() : lifetimeVisits('comparison').then(rows => rows.map(row => ({ ...row, productIds: row.id.split('-vs-') })))]);
  return comparisonRanking(rows, catalog);
}
export async function getPopularProductRanking() {
  const [catalog, rows] = await Promise.all([getServerCatalogSummaries(), lifetimeVisits('product')]);
  return productRanking(rows, catalog, 50);
}
