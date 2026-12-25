import { createHash } from "node:crypto";
import { AdminError } from "./admin-model";
// Official Shopee affiliate API (GraphQL). It reports the regular price only: the Pix discount
// shown on the product page is not in the answer, and variations appear as a price range.
type Json = Record<string, unknown>;
const object = (value: unknown): Json => value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";
// 8% and 5% off, and both together (5% coupon plus 8% on Pix), as seen on stored offers.
const PIX_RATES = [0.92, 0.95, 0.874];
export type ShopeeItem = { shopId: string; itemId: string };
export type ShopeePrice = { price: number | null; reason: string };

export function shopeeApiConfigured() {
  return Boolean(process.env.SHOPEE_AFFILIATE_APP_ID && process.env.SHOPEE_AFFILIATE_SECRET);
}

/** Listing stored by the importer as SHP<shop>-<item>. */
export function shopeeItem(externalId: unknown): ShopeeItem | null {
  const match = String(externalId ?? "").match(/^SHP(\d{1,18})-(\d{1,18})$/);
  return match ? { shopId: match[1], itemId: match[2] } : null;
}

export function readShopeePrice(value: unknown, item: ShopeeItem): ShopeePrice {
  const nodes = object(value).nodes;
  // Never attach another listing's price.
  const node = (Array.isArray(nodes) ? nodes.map(object) : []).find(entry => String(entry.itemId) === item.itemId && String(entry.shopId) === item.shopId);
  if (!node) return { price: null, reason: "anúncio não disponível na API" };
  const min = Number(node.priceMin), max = Number(node.priceMax);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0) return { price: null, reason: "preço não informado" };
  // The API does not say which variation each price belongs to.
  if (min !== max) return { price: null, reason: "preço varia conforme a opção do anúncio" };
  return { price: min, reason: "" };
}

/** A stored price that is exactly the API price with the store's Pix discount is still valid. */
export function resolveShopeePrice(price: number, storedCents: number | null): { price: number; condition: "pix" | "standard" } {
  const cents = Math.round(price * 100);
  return storedCents !== null && PIX_RATES.some(rate => Math.abs(cents * rate - storedCents) <= 1) ? { price: storedCents / 100, condition: "pix" } : { price, condition: "standard" };
}

/** One request for up to ten listings; the result follows the order of the input. */
export async function fetchShopeePrices(items: ShopeeItem[]): Promise<ShopeePrice[]> {
  if (!items.length || items.length > 10 || !items.every(item => /^\d{1,18}$/.test(item.shopId) && /^\d{1,18}$/.test(item.itemId))) throw new AdminError("Anúncio da Shopee inválido.", 422);
  const query = `{${items.map((item, index) => `o${index}:productOfferV2(itemId:${item.itemId},shopId:${item.shopId},limit:1){nodes{itemId shopId priceMin priceMax}}`).join(" ")}}`;
  const data = await shopeeRequest(query);
  return items.map((item, index) => readShopeePrice(data[`o${index}`], item));
}

/** The listing's own affiliate link, or null when the listing is not in the affiliate programme. */
export async function fetchShopeeAffiliateLink(item: ShopeeItem): Promise<string | null> {
  if (!/^\d{1,18}$/.test(item.shopId) || !/^\d{1,18}$/.test(item.itemId)) throw new AdminError("Anúncio da Shopee inválido.", 422);
  const data = await shopeeRequest(`{o0:productOfferV2(itemId:${item.itemId},shopId:${item.shopId},limit:1){nodes{itemId shopId offerLink}}}`);
  const nodes = object(data.o0).nodes;
  const node = (Array.isArray(nodes) ? nodes.map(object) : []).find(entry => String(entry.itemId) === item.itemId && String(entry.shopId) === item.shopId);
  try {
    const url = new URL(String(node?.offerLink ?? ""));
    return url.protocol === "https:" && url.hostname === "s.shopee.com.br" && !url.username && !url.password && !url.port && /^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname) ? url.href : null;
  } catch { return null; }
}

async function shopeeRequest(query: string): Promise<Json> {
  if (!shopeeApiConfigured()) throw new AdminError("API da Shopee não configurada", 503);
  const appId = process.env.SHOPEE_AFFILIATE_APP_ID!, payload = JSON.stringify({ query }), timestamp = Math.floor(Date.now() / 1000);
  const signature = createHash("sha256").update(`${appId}${timestamp}${payload}${process.env.SHOPEE_AFFILIATE_SECRET}`).digest("hex");
  let response: Response, body: Json;
  try {
    response = await fetch(ENDPOINT, { method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000), headers: { "Content-Type": "application/json", Authorization: `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}` }, body: payload });
    body = object(await response.json().catch(() => null));
  } catch { throw new AdminError("sem resposta da API da Shopee", 502); }
  // GraphQL reports refusals with HTTP 200, so a missing answer is never read as "not found".
  const failure = Array.isArray(body.errors) ? object(body.errors[0]) : null;
  if (!response.ok || failure || !body.data) {
    const code = object(failure?.extensions).code;
    throw new AdminError(`API da Shopee recusou a consulta (código ${typeof code === "number" || typeof code === "string" ? String(code).slice(0, 20) : response.status})`, 502);
  }
  return object(body.data);
}
