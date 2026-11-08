import { timingSafeEqual } from 'node:crypto';
import { ServerRequest, ServerResponse } from '@/lib/http';
import { invalidateServerCatalog } from '@/lib/server-catalog';
export async function POST(request: ServerRequest) {
  const expected = process.env.ADMIN_CACHE_TOKEN;
  const supplied = request.headers.get('authorization') ?? '';
  const wanted = expected ? `Bearer ${expected}` : '';
  if (!expected || expected.length < 40 || Buffer.byteLength(supplied) !== Buffer.byteLength(wanted) || !timingSafeEqual(Buffer.from(supplied), Buffer.from(wanted))) {
    return ServerResponse.json({error: 'Não autorizado.'}, {status: 401, headers: {'Cache-Control': 'no-store'}});
  }
  invalidateServerCatalog();
  return ServerResponse.json({updated: true}, {headers: {'Cache-Control': 'no-store'}});
}
