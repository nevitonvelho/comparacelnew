import { getServerCatalogSummaries } from "@/lib/server-catalog";
export async function GET() {
  try {
    return Response.json(await getServerCatalogSummaries(), { headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
  } catch {
    return Response.json({ error: "Catálogo indisponível." }, { status: 503, headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
  }
}
