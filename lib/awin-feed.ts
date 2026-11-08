import "server-only";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { AdminError } from "./admin-model";
import { awinPublisherId } from "./awin";
import type { AwinProgramme } from "./awin-model";
import { awinFeedFresh, awinFeedProduct, parseAwinCsv, type AwinFeed, type AwinFeedProduct } from "./awin-feed-model";

type PrivateFeed = AwinFeed & { downloadUrl: string };
type State = { list?: { key: string; expires: number; value: PrivateFeed[] }; pendingList?: Promise<PrivateFeed[]>; products: Map<string, { expires: number; value: AwinFeedProduct[] }>; pending: Map<string, Promise<AwinFeedProduct[]>> };
const globals = globalThis as typeof globalThis & { comparacelAwinFeeds?: State };
const state: State = globals.comparacelAwinFeeds ??= { products: new Map(), pending: new Map() };
export function awinFeedConfigured() { return /^[A-Za-z0-9_-]{16,128}$/.test(process.env.AWIN_FEED_KEY ?? ""); }
export function publicAwinFeed(feed: AwinFeed): AwinFeed { return { id: feed.id, advertiserId: feed.advertiserId, name: feed.name, productCount: feed.productCount, updatedAt: feed.updatedAt, fresh: awinFeedFresh(feed.updatedAt) }; }
export function allowedAwinFeedUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port || !["productdata.awin.com", "datafeed.api.productserve.com"].includes(url.hostname) || !url.pathname.startsWith("/datafeed/")) throw new AdminError("Endereço de catálogo não permitido.", 502);
  return url;
}
async function download(value: string, maximum: number) {
  try {
    const response = await fetch(allowedAwinFeedUrl(value), { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(45000) });
    if (!response.ok) { await response.body?.cancel(); throw new Error(); }
    const reader = response.body?.getReader(); if (!reader) throw new Error();
    const chunks: Uint8Array[] = []; let length = 0;
    try { while (true) { const { value, done } = await reader.read(); if (done) break; length += value.length; if (length > maximum) { await reader.cancel(); throw new Error(); } chunks.push(value); } }
    finally { reader.releaseLock(); }
    const bytes = Buffer.concat(chunks);
    return (bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes, { maxOutputLength: 32 * 1024 * 1024 }) : bytes).toString("utf8");
  } catch { throw new AdminError("Não foi possível baixar o catálogo da Awin. Confira o acesso ao feed e tente novamente.", 502); }
}
export async function readAwinFeeds(programmes: AwinProgramme[]): Promise<PrivateFeed[]> {
  if (!awinFeedConfigured()) return [];
  const key = createHash("sha256").update(`${awinPublisherId()}:${process.env.AWIN_FEED_KEY}`).digest("hex");
  let feeds: PrivateFeed[];
  if (state.list?.key === key && state.list.expires > Date.now()) feeds = state.list.value;
  else {
    if (!state.pendingList) state.pendingList = (async () => {
      const text = await download(`https://productdata.awin.com/datafeed/list/apikey/${process.env.AWIN_FEED_KEY}`, 8 * 1024 * 1024);
      const rows = parseAwinCsv(text);
      const result = rows.flatMap(row => {
        const id = row["Feed ID"], advertiserId = Number(row["Advertiser ID"]);
        if (!/^\d{1,20}$/.test(id ?? "") || !Number.isSafeInteger(advertiserId) || row["Membership Status"]?.toLowerCase() !== "active" || row["Primary Region"] !== "BR") return [];
        try { allowedAwinFeedUrl(row.URL); } catch { return []; }
        const updatedAt = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(row["Last Imported"] ?? "") ? row["Last Imported"].replace(" ", "T") + "Z" : "";
        return [{ id, advertiserId, name: String(row["Feed Name"] ?? "").slice(0, 150), productCount: Math.max(0, Number(row["No of products"]) || 0), updatedAt, fresh: awinFeedFresh(updatedAt), downloadUrl: row.URL }];
      });
      state.list = { key, expires: Date.now() + 900000, value: result }; return result;
    })();
    try { feeds = await state.pendingList; } finally { state.pendingList = undefined; }
  }
  return feeds.filter(feed => programmes.some(programme => programme.id === feed.advertiserId)).map(feed => ({ ...feed, fresh: awinFeedFresh(feed.updatedAt) }));
}
export async function readAwinFeedProducts(feed: PrivateFeed, programme: AwinProgramme): Promise<AwinFeedProduct[]> {
  const key = `${awinPublisherId()}:${feed.id}:${feed.updatedAt}`;
  const cached = state.products.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  let pending = state.pending.get(key);
  if (!pending) {
    pending = (async () => {
      const rows = parseAwinCsv(await download(feed.downloadUrl, 32 * 1024 * 1024));
      const records = rows.map(row => awinFeedProduct(row, feed, programme, awinPublisherId())).filter((row): row is AwinFeedProduct => row !== null);
      if (!records.length) throw new AdminError("O catálogo está vazio ou não contém produtos válidos. Nenhuma oferta foi alterada.", 502);
      for (const [old, cached] of state.products) if (cached.expires <= Date.now() || old.startsWith(`${awinPublisherId()}:${feed.id}:`)) state.products.delete(old);
      if (state.products.size >= 5) state.products.delete(state.products.keys().next().value!);
      state.products.set(key, { expires: Date.now() + 900000, value: records }); return records;
    })(); state.pending.set(key, pending);
  }
  try { return await pending; } finally { if (state.pending.get(key) === pending) state.pending.delete(key); }
}
