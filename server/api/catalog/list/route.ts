import { readFile } from 'node:fs/promises';
import { ServerRequest, ServerResponse } from '@/lib/http';
import { getServerCatalogSummaries } from '@/lib/server-catalog';
import { catalogListing, parseListingQuery } from '@/lib/catalog-listing';
import type { Product } from '@/lib/product-model';

/** One page of catalog cards plus facet counts, for the category and catalog filters. */
export async function GET(request: ServerRequest) {
  const query = parseListingQuery(request.urlInfo.searchParams);
  if (query.category && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(query.category)) return ServerResponse.json({ error: 'Categoria inválida.' }, { status: 400 });
  try {
    const preview = process.env.CATALOG_PREVIEW_FILE;
    const catalog: Product[] = preview ? JSON.parse(await readFile(preview, 'utf8')) : await getServerCatalogSummaries();
    return ServerResponse.json(catalogListing(catalog, query), { headers: { 'Cache-Control': 'public, max-age=60' } });
  } catch {
    return ServerResponse.json({ error: 'Catálogo indisponível.' }, { status: 503 });
  }
}
