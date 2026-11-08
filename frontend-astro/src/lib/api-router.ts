import { ServerRequest } from '../../../lib/http';
import { siteOrigin } from './catalog';

type Handler = (request: ServerRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response> | Response;
type ApiModule = Record<string, Handler>;
const modules = import.meta.glob('../../../server/api/**/route.ts') as Record<string, () => Promise<ApiModule>>;
const routes = Object.entries(modules).map(([file, load]) => {
  const path = '/api/' + file.split('/server/api/')[1].replace(/\/route\.ts$/, '');
  const names: string[] = [];
  const pattern = path.split('/').map(part => {
    if (part.startsWith('[') && part.endsWith(']')) { names.push(part.slice(1, -1)); return '([^/]+)'; }
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('/');
  return { load, names, pattern: new RegExp('^' + pattern + '$'), path };
}).sort((a, b) => a.names.length - b.names.length || b.path.length - a.path.length);

export async function handleApi(request: Request): Promise<Response> {
  const source = new URL(request.url);
  const route = routes.find(route => route.pattern.test(source.pathname));
  if (!route) return Response.json({ error: 'Rota não encontrada.' }, { status: 404 });
  const matches = route.pattern.exec(source.pathname)!;
  let params: Record<string, string>;
  try { params = Object.fromEntries(route.names.map((name, index) => [name, decodeURIComponent(matches[index + 1])])); }
  catch { return Response.json({ error: 'Caminho inválido.' }, { status: 400 }); }
  try {
    const handlers = await route.load();
    const allowed = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].filter(method => typeof handlers[method] === 'function');
    if (handlers.GET && !handlers.HEAD) allowed.push('HEAD');
    allowed.push('OPTIONS');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { Allow: allowed.join(', ') } });
    const handler = handlers[request.method] || (request.method === 'HEAD' ? handlers.GET : undefined);
    if (typeof handler !== 'function') return Response.json({ error: 'Método não permitido.' }, { status: 405, headers: { Allow: allowed.join(', ') } });
    // Authority comes from server configuration, never an internal adapter URL
    // or untrusted forwarding headers. Existing CSRF checks see the public URL.
    const url = new URL(source.pathname + source.search, siteOrigin);
    const headers = new Headers(request.headers);
    headers.set('host', url.host);
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', url.protocol.slice(0, -1));
    headers.delete('forwarded');
    const init = { method: request.method, headers, signal: request.signal,
      ...(!['GET', 'HEAD'].includes(request.method) && request.body ? { body: request.body, duplex: 'half' } : {}) } as RequestInit;
    const result = await handler(new ServerRequest(url, init), { params: Promise.resolve(params) });
    if (request.method === 'HEAD') return new Response(null, { status: result.status, headers: result.headers });
    return result;
  } catch (error) {
    console.error('API request failed', error instanceof Error ? error.name : 'UnknownError');
    return Response.json({ error: 'Serviço temporariamente indisponível.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
