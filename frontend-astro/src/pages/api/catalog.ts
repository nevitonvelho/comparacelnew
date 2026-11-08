import type { APIRoute } from 'astro';
import { getProducts } from '../../lib/public-data';
export const GET: APIRoute = async () => {
  try { return Response.json(await getProducts(), { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } }); }
  catch { return Response.json({ error: 'Catálogo temporariamente indisponível.' }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } }); }
};
