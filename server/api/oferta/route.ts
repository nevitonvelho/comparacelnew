import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { ServerRequest } from "@/lib/http";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { getServerProduct } from "@/lib/server-catalog";
import { readServerProduct } from "@/lib/server-product";
import { purchaseOffers } from "@/lib/product-offers";
import { publicProductSlug } from "@/lib/product-model";
import { clickContext, confirmationPage, isAutomatedRequest, isConfirmedClick, metaServerEvent, type ClickRecord } from "@/lib/affiliate-click";

const META_API_VERSION = "v21.0";

function redirect(location: string, status = 302) {
  return new Response(null, { status, headers: {
    Location: location,
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    // Same privacy as the previous rel="noreferrer" direct links.
    "Referrer-Policy": "no-referrer",
  } });
}

// Writes and the Conversions API call run after the redirect is returned, so a
// slow database or Meta outage never delays the visitor.
function recordInBackground(record: ClickRecord, request: ServerRequest) {
  const now = Date.now();
  getAdminDatabase().collection("affiliateClicks").doc(record.eventId)
    // Event id as document id: a repeated request (reload, double tap) is idempotent.
    .set({ ...record, createdAt: Timestamp.fromMillis(now) })
    .catch(error => console.error("Falha ao registrar clique de oferta", error instanceof Error ? error.message : "erro desconhecido"));
  const pixel = process.env.META_PIXEL_ID?.trim(), token = process.env.META_CAPI_ACCESS_TOKEN?.trim();
  if (!pixel || !/^\d{6,20}$/.test(pixel) || !token) return;
  const event = metaServerEvent(record, {
    ip: request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
    userAgent: request.headers.get("user-agent"),
    fbp: request.cookies.get("_fbp")?.value ?? null,
    fbc: request.cookies.get("_fbc")?.value ?? null,
    sourceUrl: new URL(`/produto/${publicProductSlug(record.productId)}`, request.urlInfo.origin).href,
  }, now);
  const body = { data: [event], ...(process.env.META_CAPI_TEST_EVENT_CODE ? { test_event_code: process.env.META_CAPI_TEST_EVENT_CODE } : {}) };
  fetch(`https://graph.facebook.com/${META_API_VERSION}/${pixel}/events?access_token=${encodeURIComponent(token)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
  }).then(response => { if (!response.ok) console.error("Meta Conversions API recusou o evento", response.status); })
    .catch(error => console.error("Falha na Meta Conversions API", error instanceof Error ? error.name : "erro desconhecido"));
}

export async function GET(request: ServerRequest) {
  const params = request.urlInfo.searchParams;
  const productId = params.get("p") ?? "", offerId = params.get("o") ?? "";
  if (!productId || productId.length > 400 || !offerId || offerId.length > 200) return redirect("/", 302);
  let product;
  try { product = await getServerProduct(productId) ?? await readServerProduct(productId); }
  catch (error) {
    console.error("Catálogo indisponível no redirecionamento de oferta", error instanceof Error ? error.message : "erro desconhecido");
    return redirect(/^[a-z0-9-]+$/.test(productId) ? `/produto/${publicProductSlug(productId)}` : "/", 302);
  }
  if (!product) return redirect("/", 302);
  const offer = purchaseOffers(product).find(item => item.id === offerId);
  // Offer sold out or removed since the page was rendered: show current offers.
  if (!offer?.url) return redirect(`/produto/${publicProductSlug(product.id)}#ofertas`, 302);
  // An unconfirmed request never receives the store URL: crawlers following it
  // were counted by Amazon as affiliate clicks.
  if (!isConfirmedClick(params)) {
    if (isAutomatedRequest(request.headers)) return redirect(`/produto/${publicProductSlug(product.id)}`, 302);
    return new Response(confirmationPage(params, offer.store), { headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    } });
  }
  if (request.method === "GET" && !isAutomatedRequest(request.headers)) {
    const context = clickContext(params);
    recordInBackground({
      eventId: context.eventId ?? randomUUID(),
      browserEvent: context.eventId !== null,
      metaClick: Boolean(request.cookies.get("_fbc")?.value),
      productId: product.id, productName: product.name, offerId: offer.id, merchant: offer.store,
      position: context.position, pageType: context.pageType, utm: context.utm,
    }, request);
  }
  return redirect(offer.url);
}
