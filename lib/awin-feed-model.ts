import { AdminError } from "./admin-model";
import { awinDestination, type AwinProgramme } from "./awin-model";

export type AwinFeed = { id: string; advertiserId: number; name: string; productCount: number; updatedAt: string; fresh: boolean };
export type AwinFeedProduct = { id: string; name: string; brand: string; description: string; category: string; productUrl: string; affiliateUrl: string; imageUrl: string; price: number | null; inStock: boolean | null; ean: string; mpn: string; model?: string };

export function parseAwinCsv(text: string, maximumRows = 30000): Record<string, string>[] {
  if (text.length > 32 * 1024 * 1024) throw new AdminError("O catálogo excedeu o limite de tamanho.", 502);
  const records: string[][] = []; let row: string[] = [], cell = "", quoted = false;
  const finishRow = () => { row.push(cell); cell = ""; if (row.some(value => value !== "")) records.push(row); row = []; if (records.length > maximumRows + 1) throw new AdminError("O catálogo excedeu o limite de produtos.", 502); };
  const input = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (char === '"') {
      if (quoted && input[index + 1] === '"') { cell += '"'; index++; }
      else if (quoted || cell === "") quoted = !quoted;
      else throw new AdminError("O feed contém um CSV inválido.", 502);
    } else if (char === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) { if (char === "\r" && input[index + 1] === "\n") index++; finishRow(); }
    else cell += char;
    if (cell.length > 100000 || row.length > 200) throw new AdminError("O feed contém um campo muito grande.", 502);
  }
  if (quoted) throw new AdminError("O feed foi recebido incompleto.", 502);
  if (row.length || cell) finishRow();
  const headers = records.shift();
  if (!headers?.length || new Set(headers).size !== headers.length) throw new AdminError("O feed não contém colunas válidas.", 502);
  return records.map(values => {
    if (values.length !== headers.length) throw new AdminError("O feed contém uma linha incompleta.", 502);
    return Object.fromEntries(headers.map((header, index) => [header, values[index]]));
  });
}

export function awinFeedFresh(updatedAt: string, now = Date.now()) {
  const time = Date.parse(updatedAt);
  return Number.isFinite(time) && time <= now + 3600000 && now - time <= 48 * 3600000;
}
export function awinFeedLink(value: string, programme: AwinProgramme, publisher: string, productId: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !["awin1.com", "www.awin1.com"].includes(url.hostname) || url.username || url.password || url.port || url.pathname !== "/pclick.php"
    || url.searchParams.getAll("p").length !== 1 || url.searchParams.get("p") !== productId
    || url.searchParams.getAll("a").length !== 1 || url.searchParams.get("a") !== publisher
    || url.searchParams.getAll("m").length !== 1 || url.searchParams.get("m") !== String(programme.id)) throw new AdminError("O link do feed não corresponde à sua conta ou à loja.", 502);
  return url.href;
}
export function awinFeedProduct(row: Record<string, string>, feed: AwinFeed, programme: AwinProgramme, publisher: string): AwinFeedProduct | null {
  if (row.merchant_id !== String(programme.id) || row.data_feed_id !== feed.id || !/^[A-Za-z0-9_-]{1,100}$/.test(row.aw_product_id ?? "") || !row.product_name?.trim()) return null;
  const currency = row.currency || programme.currency;
  if (currency !== "BRL") return null;
  let productUrl: string, affiliateUrl: string;
  try { productUrl = awinDestination(row.merchant_deep_link, programme); affiliateUrl = awinFeedLink(row.aw_deep_link, programme, publisher, row.aw_product_id); } catch { return null; }
  const raw = row.search_price?.trim() ?? "";
  const number = /^\d+(?:[.,]\d{1,4})?$/.test(raw) ? Number(raw.replace(",", ".")) : NaN;
  const stock = (row.in_stock || row.stock_status || "").trim().toLowerCase();
  const clean = (value = "", max = 2000) => {
    let text = "", tag = false;
    for (const char of value) { if (char === "<") tag = true; else if (char === ">") { tag = false; text += " "; } else if (!tag) text += char; }
    return text.replace(/\s+/g, " ").trim().slice(0, max);
  };
  return { id: row.aw_product_id, name: clean(row.product_name, 300), brand: clean(row.brand_name, 120), description: clean(row.description, 40000), category: clean(row.merchant_category || row.category_name), productUrl, affiliateUrl,
    // Prefer Awin's own image CDN over the merchant's: it serves every advertiser
    // from one host, so the import fetch allowlist stays a single known pattern
    // instead of growing a CDN per store. The merchant URL remains the fallback.
    imageUrl: row.aw_image_url || row.merchant_image_url || "", price: Number.isFinite(number) && number > 0 && number <= 100000000 ? Math.round(number * 100) / 100 : null,
    inStock: ["1", "true", "yes", "in stock", "em estoque"].includes(stock) ? true : ["0", "false", "no", "out of stock", "sem estoque"].includes(stock) ? false : null,
    ean: clean(row.ean || row.product_GTIN, 50), mpn: clean(row.mpn, 100), model: clean(row.model_number, 100) };
}
