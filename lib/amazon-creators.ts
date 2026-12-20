import { AdminError } from "./admin-model";
// Official Amazon Creators API. Only a confirmed price for a new, purchasable offer is
// returned: the API also reports "out of stock" when a product merely has no featured
// offer, so every other answer must be confirmed on the product page.
// unfeatured: no offer is featured now, so sellers must be looked up in the buying options.
export type AmazonApiPrice = { price: number | null; reason: string; unfeatured?: boolean };
type Json = Record<string, unknown>;
const object = (value: unknown): Json => value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
const list = (value: unknown) => Array.isArray(value) ? value.map(object) : [];
const MARKETPLACE = "www.amazon.com.br";
const OFFER_RESOURCES = ["price", "availability", "condition", "dealDetails", "isBuyBoxWinner", "type"].map(name => `offersV2.listings.${name}`);
let token: { value: string; clientId: string; expiresAt: number } | null = null;

export function amazonApiConfigured() {
  return Boolean(process.env.AMAZON_CREATORS_CLIENT_ID && process.env.AMAZON_CREATORS_CLIENT_SECRET && process.env.AMAZON_PARTNER_TAG);
}

export function readAmazonApiPrice(value: unknown, asin: string): AmazonApiPrice {
  // Results may come in any order; never attach another product's price.
  const item = list(object(object(value).itemsResult).items).find(entry => entry.asin === asin);
  if (!item) return { price: null, reason: "produto não disponível na API", unfeatured: true };
  let reason = "sem oferta em destaque", unfeatured = true;
  for (const listing of list(object(item.offersV2).listings)) {
    if (listing.isBuyBoxWinner !== true) continue;
    const stock = String(object(listing.availability).type);
    if (!["OUT_OF_STOCK", "UNAVAILABLE"].includes(stock)) unfeatured = false;
    // LEADTIME is on sale, only with a longer dispatch time.
    if (!["IN_STOCK", "IN_STOCK_SCARCE", "LEADTIME"].includes(stock)) { reason = "sem estoque confirmado"; continue; }
    if (object(listing.condition).value !== "New") { reason = "oferta em destaque não é de produto novo"; continue; }
    if (listing.type === "SUBSCRIBE_AND_SAVE") { reason = "preço só para assinatura"; continue; }
    if (/^PRIME_/.test(String(object(listing.dealDetails).accessType ?? ""))) { reason = "preço só para assinantes Prime"; continue; }
    if (listing.violatesMAP === true) { reason = "preço oculto pela Amazon"; continue; }
    const money = object(object(listing.price).money);
    if (money.currency === "BRL" && typeof money.amount === "number" && Number.isFinite(money.amount) && money.amount > 0) return { price: money.amount, reason: "" };
    reason = "preço não informado";
  }
  return { price: null, reason, unfeatured };
}

/**
 * Amazon Brasil discounts 5% or 10% for Pix and the product page shows that price, but the API
 * only reports the regular one. A stored price that is exactly that discount is still valid.
 */
export function keepAmazonPixPrice(price: number, storedCents: number | null) {
  const cents = Math.round(price * 100);
  return storedCents !== null && [0.95, 0.9].some(rate => Math.abs(cents * rate - storedCents) <= 1) ? storedCents / 100 : price;
}

async function accessToken() {
  const clientId = process.env.AMAZON_CREATORS_CLIENT_ID!;
  if (token && token.clientId === clientId && token.expiresAt > Date.now()) return token.value;
  const response = await fetch("https://api.amazon.com/auth/o2/token", {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials", client_id: clientId, client_secret: process.env.AMAZON_CREATORS_CLIENT_SECRET, scope: "creatorsapi::default" }),
  });
  const data = object(await response.json().catch(() => null));
  if (!response.ok || typeof data.access_token !== "string" || !data.access_token) throw new AdminError(`autenticação recusada (código ${response.status})`, 502);
  token = { value: data.access_token, clientId, expiresAt: Date.now() + Math.max(0, (Number(data.expires_in) || 0) - 60) * 1000 };
  return token.value;
}

export async function fetchAmazonApiPrice(asin: string): Promise<AmazonApiPrice> {
  return (await fetchAmazonApiPrices([asin])).get(asin)!;
}

/** One request for up to ten products; every requested ASIN is present in the result. */
export async function fetchAmazonApiPrices(asins: string[]): Promise<Map<string, AmazonApiPrice>> {
  if (!asins.length || asins.length > 10 || !asins.every(asin => /^[A-Z0-9]{10}$/.test(asin))) throw new AdminError("ASIN inválido", 422);
  const data = await amazonRequest("getItems", { itemIds: asins, resources: OFFER_RESOURCES });
  return new Map(asins.map(asin => [asin, readAmazonApiPrice(data, asin)]));
}

export type AmazonListing = { asin: string; url: string; title: string; brand: string; model: string; partNumber: string; color: string; eans: string[]; units: number; price: number };
/** New, purchasable listings found by name, with the identity fields declared by the seller. */
export async function searchAmazonListings(keywords: string): Promise<AmazonListing[]> {
  const data = await amazonRequest("searchItems", { keywords: keywords.slice(0, 200), itemCount: 10, resources: ["itemInfo.title", "itemInfo.byLineInfo", "itemInfo.externalIds", "itemInfo.manufactureInfo", "itemInfo.productInfo", ...OFFER_RESOURCES] });
  return list(object(object(data).searchResult).items).flatMap(item => {
    const asin = String(item.asin), info = object(item.itemInfo), product = object(info.productInfo), made = object(info.manufactureInfo), ids = object(info.externalIds);
    const { price } = readAmazonApiPrice({ itemsResult: { items: [item] } }, asin), shown = (value: unknown) => String(object(value).displayValue ?? "").trim();
    const url = URL.canParse(String(item.detailPageURL)) ? new URL(String(item.detailPageURL)) : null;
    // The link is stored and paid for: accept only this product with this site's tag.
    if (price === null || url?.origin !== `https://${MARKETPLACE}` || !url.pathname.includes(`/dp/${asin}`) || url.searchParams.get("tag") !== process.env.AMAZON_PARTNER_TAG) return [];
    const eans = ["eans", "upcs"].flatMap(name => { const values = object(ids[name]).displayValues; return Array.isArray(values) ? values.map(String) : []; });
    return [{ asin, url: url.href, title: shown(info.title), brand: shown(object(info.byLineInfo).brand), model: shown(made.model), partNumber: shown(made.itemPartNumber), color: shown(product.color), eans, units: Number(object(product.unitCount).displayValue ?? 1), price }];
  });
}

/** Returns null when Amazon does not know the requested items. */
async function amazonRequest(operation: "getItems" | "searchItems", input: Json): Promise<unknown> {
  if (!amazonApiConfigured()) throw new AdminError("API da Amazon não configurada", 503);
  try {
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(`https://creatorsapi.amazon/catalog/v1/${operation}`, {
        method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await accessToken()}`, "x-marketplace": MARKETPLACE },
        body: JSON.stringify({ partnerTag: process.env.AMAZON_PARTNER_TAG, marketplace: MARKETPLACE, ...input }),
      });
      const data = await response.json().catch(() => null);
      if (response.ok) return data;
      if (response.status === 401 && attempt === 0) { token = null; continue; }
      if (response.status === 404) return null;
      const detail = object(data).reason ?? object(data).type;
      throw new AdminError(`acesso recusado (código ${response.status}${typeof detail === "string" ? `, ${detail.slice(0, 60)}` : ""})`, 502);
    }
  } catch (error) {
    if (error instanceof AdminError) throw error;
    throw new AdminError("sem resposta da API", 502);
  }
}
