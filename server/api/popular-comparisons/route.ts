import { ServerRequest, ServerResponse } from '@/lib/http';
import { getComparisonRanking } from '@/lib/server-rankings';
import { categoryNames } from '@/lib/product-model';
export async function GET(request: ServerRequest) {
  const params = request.urlInfo.searchParams, category = params.get('category') ?? 'todas', period = params.get('period') ?? '7d', page = Number(params.get('page') ?? 1), q = (params.get('q') ?? '').trim().slice(0, 120).toLocaleLowerCase('pt-BR');
  if ((category !== 'todas' && !Object.hasOwn(categoryNames, category)) || !['all', '7d'].includes(period) || !Number.isInteger(page) || page < 1 || page > 1000) return ServerResponse.json({ error: 'Filtro inválido.' }, { status: 400 });
  try {
    const items = (await getComparisonRanking(period as 'all' | '7d')).filter(item => (category === 'todas' || item.category === category) && (!q || item.products.some(product => `${product.name} ${product.brand}`.toLocaleLowerCase('pt-BR').includes(q))));
    const pageSize = 24;
    return ServerResponse.json({ comparisons: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize, hasMore: page * pageSize < items.length, periodDays: period === '7d' ? 7 : null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Falha no ranking de comparações', error instanceof Error ? error.message : 'erro desconhecido');
    return ServerResponse.json({ error: 'Comparações indisponíveis' }, { status: 503 });
  }
}
