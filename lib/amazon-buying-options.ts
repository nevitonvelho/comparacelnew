import { load } from "cheerio";
import { AdminError } from "./admin-model";
import { fetchImportResource } from "./admin-import-fetch";
// "Ver todas as opções de compra": sellers that have the product when Amazon features none.
// price is the lowest new offer; none means there is no new offer sold from Brazil.
export type AmazonBuyingOptions = { price: number | null; none: boolean };

export function readAmazonBuyingOptions(html: string, asin: string): AmazonBuyingOptions {
  const $ = load(html);
  $("style, script").remove();
  const total = Number($("#aod-total-offer-count").attr("value") ?? NaN);
  // Without the panel counter this is a challenge or an unknown layout, never "unavailable".
  if (!Number.isInteger(total) || total < 0) throw new AdminError("A Amazon não retornou as opções de compra.", 502);
  const prices: number[] = [];
  let others = 0;
  $("#aod-pinned-offer, #aod-offer").each((_, element) => {
    const card = $(element), condition = card.find("#aod-offer-heading").text().trim();
    if (!condition) return;
    const used = /usad|used|renewed|recondicionad|refurbished/i.test(condition);
    if (used || !/\b(novo|nova|new)\b/i.test(condition)) { if (used) others++; return; }
    if (/envio internacional|amazon\s*global|taxas de importa[cç][aã]o|tributos de importa[cç][aã]o|import fees|ships from china|origem do envio:?\s+(?!brasil)\S/i.test(card.text().replace(/\s+/g, " "))) { others++; return; }
    const ids = [...(card.find("[data-aod-atc-action]").attr("data-aod-atc-action") ?? "").matchAll(/"asin":"([A-Z0-9]{10})"/g)].map(match => match[1]);
    if (!ids.length || ids.some(id => id !== asin)) return;
    const area = card.find("#aod-offer-price, [id^='aod-price-']").first();
    const text = [area.find(".apex-pricetopay-accessibility-label").first().text(), area.find(".a-price .a-offscreen").first().text(), `R$ ${area.find(".a-price-whole").first().text()}${area.find(".a-price-fraction").first().text()}`].find(value => /\d/.test(value)) ?? "";
    const match = text.replace(/\s+/g, " ").match(/R\$\s*(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})(?!\d)/);
    const price = match ? Number(`${match[1].replaceAll(".", "")}.${match[2]}`) : 0;
    if (price > 0) prices.push(price);
  });
  return { price: prices.length ? Math.min(...prices) : null, none: !prices.length && others >= total };
}

export async function fetchAmazonBuyingOptions(asin: string): Promise<AmazonBuyingOptions> {
  if (!/^[A-Z0-9]{10}$/.test(asin)) throw new AdminError("ASIN inválido", 422);
  const page = await fetchImportResource(`https://www.amazon.com.br/gp/product/ajax/aodAjaxMain/?asin=${asin}&pc=dp&experienceId=aodAjaxMain`, "amazon").catch(error => {
    // The listing was removed from Amazon: its product page also answers 404.
    if (error instanceof AdminError && /HTTP 404\b/.test(error.message)) return null;
    throw error;
  });
  if (!page) return { price: null, none: true };
  return readAmazonBuyingOptions(page.bytes.toString("utf8"), asin);
}
