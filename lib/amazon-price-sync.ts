import type { Firestore } from "firebase-admin/firestore";
import { AdminError } from "./admin-model";
import { saveRefreshedPrice } from "./admin-price-update";
import { sourceAccessBlocked } from "./admin-price-guard";
import { fetchAmazonBuyingOptions } from "./amazon-buying-options";
import { findAmazonSubstitute, replaceAmazonListing, type Substitute } from "./amazon-substitute";
import { fetchAmazonApiPrices, keepAmazonPixPrice } from "./amazon-creators";
// An unchanged price is written once a day at most: every product write is also journaled.
const RECHECK_MS = 20 * 60 * 60 * 1000;
type Target = { productId: string; offerId: string; url: string; asin: string; cents: number | null; available: boolean; checkedAt: number };
export type AmazonSyncResult = { offers: number; confirmed: number; changed: number; saved: number; skipped: number; looked: number; replaced: number; hidden: number; blocked: boolean };
type Options = { dryRun?: boolean; limit?: number; now?: number; pauseMs?: number; lookPauseMs?: number; onChange?: (target: Target, price: number | null) => void; onReplace?: (target: Target, substitute: Substitute) => void };
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function amazonOfferAsin(offer: Record<string, unknown>) {
  try {
    const url = new URL(String(offer.url));
    if (!["amazon.com.br", "www.amazon.com.br", "amzn.to"].includes(url.hostname)) return "";
    const asin = url.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/i)?.[1] ?? String(offer.external_id ?? "");
    return /^[A-Z0-9]{10}$/i.test(asin) ? asin.toUpperCase() : "";
  } catch { return ""; }
}

/**
 * Updates the Amazon offers of published products. When the API has no featured offer, the
 * buying options decide: another seller's price is saved, and a listing nobody sells is replaced by another listing
 * of the same product or, without one, hidden.
 * Anything else that is not confirmed stays as it is.
 */
export async function syncAmazonPrices(db: Firestore, { dryRun = false, limit = Infinity, now = Date.now(), pauseMs = 1500, lookPauseMs = 3000, onChange, onReplace }: Options = {}): Promise<AmazonSyncResult> {
  const snapshot = await db.collection("products").select("offers", "isActive", "mergedInto").get();
  const targets: Target[] = [];
  for (const product of snapshot.docs) {
    const data = product.data();
    if (data.isActive !== true || data.mergedInto || !Array.isArray(data.offers)) continue;
    for (const offer of data.offers as Record<string, unknown>[]) {
      const asin = amazonOfferAsin(offer);
      if (!asin) continue;
      const checked = offer.priceCheckedAt as { toMillis?: () => number } | null | undefined;
      targets.push({ productId: product.id, offerId: String(offer.id), url: String(offer.url), asin, cents: typeof offer.priceCents === "number" ? offer.priceCents : null, available: offer.is_available === true, checkedAt: checked?.toMillis?.() ?? 0 });
    }
  }
  // Oldest first, so an interrupted run continues where it stopped.
  targets.sort((a, b) => a.checkedAt - b.checkedAt);
  targets.splice(Math.min(limit, targets.length));
  const asins = [...new Set(targets.map(target => target.asin))];
  const result: AmazonSyncResult = { offers: targets.length, confirmed: 0, changed: 0, saved: 0, skipped: 0, looked: 0, replaced: 0, hidden: 0, blocked: false };
  const unfeatured: Target[] = [];
  const save = async (target: Target, price: number | null) => {
    const changed = price === null ? target.available : Math.round(price * 100) !== target.cents;
    if (price !== null) result.confirmed++;
    if (price !== null && changed) result.changed++;
    if (price === null && changed) result.hidden++;
    if (changed) onChange?.(target, price);
    if (dryRun || !changed && (target.available || price === null) && now - target.checkedAt < RECHECK_MS) return;
    try {
      await saveRefreshedPrice(db, { uid: "amazon-sync" }, target.productId, target.offerId, target.url, price, target.cents, "standard", "amazon-sync");
      result.saved++;
    } catch (error) {
      // Edited, removed or saved by someone else meanwhile: the next run picks it up.
      if (!(error instanceof AdminError) && (error as { status?: number })?.status !== 409) throw error;
      result.skipped++;
    }
  };
  for (let index = 0; index < asins.length; index += 10) {
    // The API accepts one request per second, shared with the other sites using this credential.
    if (index) await wait(pauseMs);
    const group = asins.slice(index, index + 10);
    const prices = await fetchAmazonApiPrices(group).catch(async () => { await wait(pauseMs * 4); return fetchAmazonApiPrices(group); });
    for (const target of targets) {
      const answer = prices.get(target.asin);
      if (!answer) continue;
      if (answer.price !== null) await save(target, keepAmazonPixPrice(answer.price, target.cents));
      // Hidden offers are looked up once a day only.
      else if (answer.unfeatured && (target.available || now - target.checkedAt >= RECHECK_MS)) unfeatured.push(target);
    }
  }
  let failures = 0;
  for (const target of unfeatured) {
    if (result.looked++) await wait(lookPauseMs);
    try {
      const options = await fetchAmazonBuyingOptions(target.asin);
      failures = 0;
      if (options.price !== null) await save(target, keepAmazonPixPrice(options.price, target.cents));
      else if (options.none) {
        const substitute = await findAmazonSubstitute(db, target.productId, target.offerId).catch(error => { if (error instanceof AdminError) return null; throw error; });
        if (!substitute) { await save(target, null); continue; }
        result.replaced++; onReplace?.(target, substitute);
        if (dryRun) continue;
        try { await replaceAmazonListing(db, target.productId, target.offerId, target.url, substitute); result.saved++; }
        catch (error) { if (!(error instanceof AdminError) && (error as { status?: number })?.status !== 409) throw error; result.skipped++; }
      }
    } catch (error) {
      if (!(error instanceof AdminError)) throw error;
      // Never insist when Amazon refuses: the next run continues with the oldest offers.
      if (sourceAccessBlocked(error.message) || ++failures === 3) { result.blocked = true; break; }
    }
  }
  return result;
}
