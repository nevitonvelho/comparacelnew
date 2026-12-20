import { ServerRequest } from "@/lib/http";
import { getServerProduct } from "@/lib/server-catalog";
import { catalogSummary } from "@/lib/catalog-summary";
import { getServerPriceHistory } from "@/lib/server-public-data";
import { getServerProductMetrics } from "@/lib/server-metrics";
import { hasActiveOffer } from "@/lib/product-offers";

// Public, read-only product data for the mobile app (same data shown on the product page).
// GET /api/mobile?product=<id> -> { product, history, historyUnavailable, metrics }
const headers = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };

export async function GET(request: ServerRequest) {
  const id = new URL(request.url).searchParams.get("product") ?? "";
  if (!/^[a-zA-Z0-9_-]{1,400}$/.test(id))
    return Response.json({ error: "Produto inválido." }, { status: 400, headers });
  try {
    const product = await getServerProduct(id);
    if (!product || !hasActiveOffer(product) || product.identityReviewRequired)
      return Response.json({ error: "Produto indisponível." }, { status: 404, headers });
    const [history, metrics] = await Promise.allSettled([
      getServerPriceHistory(product.id),
      getServerProductMetrics(product.id),
    ]);
    const points = history.status === "fulfilled" ? history.value : [];
    const stores = [...new Set(points.map((point) => point.storeId))];
    return Response.json(
      {
        product: catalogSummary(product),
        // Keep the payload small: the latest 120 captures per store.
        history: stores.flatMap((store) => points.filter((point) => point.storeId === store).slice(-120)),
        historyUnavailable: history.status === "rejected",
        metrics: metrics.status === "fulfilled" ? metrics.value : null,
      },
      { headers },
    );
  } catch {
    return Response.json({ error: "Dados indisponíveis. Tente novamente." }, { status: 503, headers });
  }
}
