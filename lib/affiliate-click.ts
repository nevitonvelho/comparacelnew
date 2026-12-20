// Shared by the browser click handler and the /api/oferta redirect endpoint.
// Every value here is an allowlisted, length-limited token: never store link
// URLs, search text, e-mail addresses or other user content.

export const AFFILIATE_CLICK_EVENT = "AffiliateClick";
export const OFFER_REDIRECT_PATH = "/api/oferta";
export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
export type UtmKey = typeof UTM_KEYS[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PAGE_TYPES = new Set(["product", "comparison", "home", "catalog", "brand", "category", "search", "blog"]);

export function eventIdOrNull(value: unknown) {
  return typeof value === "string" && UUID.test(value) ? value : null;
}
function token(value: unknown, max: number) {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().slice(0, max);
  return /^[\p{L}\p{N} ._:+-]+$/u.test(cleaned) ? cleaned : null;
}

// Relative URL for an offer button. The store URL is resolved on the server
// from the catalog, so the endpoint can never be used as an open redirect.
export function offerRedirectHref(productId: string, offerId: string, position?: string) {
  const query = new URLSearchParams({ p: productId, o: offerId });
  if (position) query.set("pos", position);
  return `${OFFER_REDIRECT_PATH}?${query}`;
}

export type ClickContext = { eventId: string | null; position: string | null; pageType: string | null; utm: Partial<Record<UtmKey, string>> };
export function clickContext(params: URLSearchParams): ClickContext {
  const utm: Partial<Record<UtmKey, string>> = {};
  for (const key of UTM_KEYS) { const value = token(params.get(key), 100); if (value) utm[key] = value; }
  const page = params.get("pt");
  return {
    eventId: eventIdOrNull(params.get("eid")),
    position: /^[a-z0-9_]{1,40}$/.test(params.get("pos") ?? "") ? params.get("pos") : null,
    pageType: page && PAGE_TYPES.has(page) ? page : null,
    utm,
  };
}

// Link checkers, crawlers and speculative prefetches must not count as clicks.
export function isAutomatedRequest(headers: Headers) {
  const purpose = `${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""} ${headers.get("x-moz") ?? ""}`;
  if (/prefetch|prerender/i.test(purpose)) return true;
  const agent = headers.get("user-agent") ?? "";
  return !agent || /bot|crawl|spider|slurp|facebookexternalhit|meta-externalagent|preview|whatsapp|headless|curl|wget|python|go-http|java\/|okhttp|monitor/i.test(agent);
}

export type ClickRecord = {
  eventId: string; productId: string; productName: string; offerId: string; merchant: string;
  position: string | null; pageType: string | null; utm: Partial<Record<UtmKey, string>>;
  // true when the browser created the event id (and therefore also sent the Pixel event)
  browserEvent: boolean; metaClick: boolean;
};

// Conversions API payload. Shares event_name + event_id with the browser
// Pixel event so Meta keeps only one of the two.
export function metaServerEvent(record: ClickRecord, request: { ip: string | null; userAgent: string | null; fbp: string | null; fbc: string | null; sourceUrl: string }, now: number) {
  const user_data: Record<string, string> = {};
  if (request.ip) user_data.client_ip_address = request.ip;
  if (request.userAgent) user_data.client_user_agent = request.userAgent;
  if (request.fbp) user_data.fbp = request.fbp;
  if (request.fbc) user_data.fbc = request.fbc;
  return {
    event_name: AFFILIATE_CLICK_EVENT,
    event_time: Math.floor(now / 1000),
    event_id: record.eventId,
    action_source: "website",
    event_source_url: request.sourceUrl,
    user_data,
    custom_data: pixelParameters(record),
  };
}

export function pixelParameters(data: { productId?: string | null; productName?: string | null; merchant?: string | null; offerId?: string | null; position?: string | null; pageType?: string | null }) {
  const result: Record<string, string | string[]> = { content_type: "product" };
  if (data.productId) { result.content_ids = [data.productId]; result.product_id = data.productId; }
  if (data.productName) result.content_name = result.product_name = data.productName;
  if (data.merchant) result.store = data.merchant;
  if (data.offerId) result.offer_id = data.offerId;
  if (data.position) result.button_position = data.position;
  if (data.pageType) result.page_type = data.pageType;
  return result;
}
