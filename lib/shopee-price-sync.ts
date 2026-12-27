import type { Firestore } from "firebase-admin/firestore";
import { AdminError } from "./admin-model";
import { saveRefreshedPrice } from "./admin-price-update";
import { fetchShopeePrices, resolveShopeePrice, shopeeItem, type ShopeeItem } from "./shopee-affiliate";
// An unchanged price is written once a day at most: every product write is also journaled.
const RECHECK_MS = 20 * 60 * 60 * 1000;
// A listing still on sale is confirmed daily, so this long without it means it is gone.
const HIDE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
type Target = { productId: string; offerId: string; url: string; item: ShopeeItem; cents: number | null; available: boolean; from: boolean; checkedAt: number };
export type ShopeeSyncResult = { offers: number; confirmed: number; changed: number; saved: number; skipped: number; unconfirmed: number; suspicious: number; hidden: number };
type Options = { dryRun?: boolean; limit?: number; now?: number; pauseMs?: number; onChange?: (target: Target, price: number, condition: string, from: boolean) => void; onSkip?: (target: Target, reason: string) => void; onHide?: (target: Target) => void };
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Updates the Shopee offers of published products. Listings whose variations have
 * different prices follow the lowest one, marked "from". Missing listings, mixed capacities and
 * implausible jumps keep the last price for review. A listing missing for seven days is hidden and
 * comes back with its price; an offer turned off by a person is never touched.
 */
export async function syncShopeePrices(db: Firestore, { dryRun = false, limit = Infinity, now = Date.now(), pauseMs = 1500, onChange, onSkip, onHide }: Options = {}): Promise<ShopeeSyncResult> {
  const snapshot = await db.collection("products").select("offers", "isActive", "mergedInto").get();
  const targets: Target[] = [];
  for (const product of snapshot.docs) {
    const data = product.data();
    if (data.isActive !== true || data.mergedInto || !Array.isArray(data.offers)) continue;
    for (const offer of data.offers as Record<string, unknown>[]) {
      const item = shopeeItem(offer.external_id);
      if (!item || offer.is_available !== true && offer.unavailableBy !== "shopee-sync") continue;
      const checked = offer.priceCheckedAt as { toMillis?: () => number } | null | undefined;
      targets.push({ productId: product.id, offerId: String(offer.id), url: String(offer.url), item, cents: typeof offer.priceCents === "number" ? offer.priceCents : null, available: offer.is_available === true, from: offer.priceFrom === true, checkedAt: checked?.toMillis?.() ?? 0 });
    }
  }
  // Oldest first, so an interrupted run continues where it stopped.
  targets.sort((a, b) => a.checkedAt - b.checkedAt);
  targets.splice(Math.min(limit, targets.length));
  const result: ShopeeSyncResult = { offers: targets.length, confirmed: 0, changed: 0, saved: 0, skipped: 0, unconfirmed: 0, suspicious: 0, hidden: 0 };
  const missing: Target[] = [];
  for (let index = 0; index < targets.length; index += 10) {
    if (index) await wait(pauseMs);
    const group = targets.slice(index, index + 10), items = group.map(target => target.item);
    const prices = await fetchShopeePrices(items).catch(async () => { await wait(pauseMs * 4); return fetchShopeePrices(items); });
    for (const [position, target] of group.entries()) {
      const answer = prices[position];
      if (answer.price === null) { result.unconfirmed++; if (answer.missing && target.available) missing.push(target); onSkip?.(target, answer.reason); continue; }
      const resolved = resolveShopeePrice(answer, target.cents);
      if (!resolved) { result.unconfirmed++; onSkip?.(target, "anúncio com várias capacidades, sem preço por opção"); continue; }
      const { price, condition, from } = resolved, cents = Math.round(price * 100);
      // A listing reused for another product keeps its address but not its price.
      if (target.cents && (cents > target.cents * 2 || cents < target.cents / 2)) { result.suspicious++; onSkip?.(target, `preço suspeito: ${target.cents / 100} -> ${price}`); continue; }
      const changed = cents !== target.cents;
      result.confirmed++;
      if (changed) { result.changed++; onChange?.(target, price, condition, from); }
      if (dryRun || !changed && from === target.from && target.available && now - target.checkedAt < RECHECK_MS) continue;
      try {
        await saveRefreshedPrice(db, { uid: "shopee-sync" }, target.productId, target.offerId, target.url, price, target.cents, condition, "shopee-sync", from);
        result.saved++;
      } catch (error) {
        // Edited, removed or saved by someone else meanwhile: the next run picks it up.
        if (!(error instanceof AdminError) && (error as { status?: number })?.status !== 409) throw error;
        result.skipped++;
      }
    }
  }
  // Many gone at once is a problem with the API or the account, not with the listings.
  if (missing.length > Math.max(5, targets.length * 0.2)) return result;
  for (const target of missing) {
    if (now - target.checkedAt < HIDE_AFTER_MS) continue;
    onHide?.(target);
    if (dryRun) { result.hidden++; continue; }
    try {
      await saveRefreshedPrice(db, { uid: "shopee-sync" }, target.productId, target.offerId, target.url, null, target.cents, "standard", "shopee-sync");
      result.hidden++;
    } catch (error) {
      if (!(error instanceof AdminError) && (error as { status?: number })?.status !== 409) throw error;
      result.skipped++;
    }
  }
  return result;
}
