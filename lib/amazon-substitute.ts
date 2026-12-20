import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { AdminError } from "./admin-model";
import { searchAmazonListings, type AmazonListing } from "./amazon-creators";
import { validGtin } from "./product-identity";
// Replaces an Amazon listing nobody sells by another listing of the very same product.
// Any doubt means no replacement: a wrong match would show another product's price.
type Spec = { name?: string; keySlug?: string; display?: unknown; value_text?: unknown; value?: unknown };
export type CatalogIdentity = { name: string; brand: string; category: string; specs: Spec[] };

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const words = (value: string) => plain(value).replace(/[^a-z0-9]+/g, " ").trim();
const code = (value: string) => plain(value).replace(/[^a-z0-9]/g, "");
const same = (left: Set<string>, right: Set<string>) => left.size === right.size && [...left].every(value => right.has(value));
const meets = (left: Set<string>, right: Set<string>) => [...left].some(value => right.has(value));
const COLORS: Record<string, string> = { preta: "preto", black: "preto", branca: "branco", white: "branco", blue: "azul", green: "verde", pink: "rosa", silver: "prata", dourada: "dourado", gold: "dourado", roxa: "roxo", purple: "roxo", vermelha: "vermelho", red: "vermelho", gray: "cinza", grey: "cinza", amarela: "amarelo", laranja: "laranja", grafite: "grafite", inox: "inox", bege: "bege", marrom: "marrom", lilas: "lilas", titanio: "titanio", camuflada: "camuflado", camuflado: "camuflado" };
for (const color of Object.values(COLORS)) COLORS[color] = color;
const colors = (value: string) => new Set(words(value).split(" ").flatMap(word => COLORS[word] ?? []));
const voltages = (value: string) => new Set([...(/\bbivolt\b/i.test(value) ? ["bivolt"] : []), ...[...value.matchAll(/\b(110|115|120|127|220|230|240)\s*-?\s*(?:v\b|volts?\b|,\s*volts?\b)/gi)].map(match => Number(match[1]) < 200 ? "127" : "220")]);
const UNITS: [string, RegExp][] = [["gb", /(\d+(?:[.,]\d+)?)\s*(gb|tb)\b/gi], ["l", /(\d+(?:[.,]\d+)?)\s*(?:l|litros?)\b/gi], ["btu", /(\d{1,2}[.,]?\d{3})\s*btus?\b/gi], ["kg", /(\d+(?:[.,]\d+)?)\s*(?:kg|quilos?)\b/gi], ["in", /(\d{1,3}(?:[.,]\d+)?)\s*(?:["”″]|''|pol\b|polegadas?\b)/gi], ["hz", /(\d{2,3})\s*hz\b/gi], ["w", /(\d{2,5})\s*w\b/gi], ["mm", /(\d{2,3})\s*mm\b/gi], ["ml", /(\d+)\s*ml\b/gi], ["bocas", /(\d)\s*(?:bocas|queimadores)\b/gi]];
const measures = (value: string, [unit, pattern]: [string, RegExp]) => new Set([...value.matchAll(pattern)].map(match => unit === "btu" ? match[1].replace(/\D/g, "") : String(Number(match[1].replace(",", ".")) * (match[2]?.toLowerCase() === "tb" ? 1024 : 1))));
const EDITION = /\b(?:pro|max|plus|ultra|mini|lite|fe|air|se|slim|5g|4g|cellular|gps|kit|combo|par|refil|capa|suporte|controle|seminovo|usado|usada|recondicionado|renewed|vitrine)\b/g;
const editions = (value: string) => new Set(words(value.replace(/\+/g, " plus ")).match(EDITION) ?? []);
const supply = (value: string) => /\b(?:com|c)\s+(?:fonte|injetor)\b/.test(words(value)) ? "com" : /\b(?:sem|s)\s+(?:fonte|injetor)\b/.test(words(value)) ? "sem" : "";
// Codes long enough to name one model; sizes, sockets and processors are not models.
const modelCode = (value: string) => { const clean = code(value); return clean.length >= 6 && clean.length <= 40 && /[a-z]/.test(clean) && /\d/.test(clean) && !/^(?:\d+(?:gb|tb|w|v|hz|l|btus?|mah|mm|cm|kg|ml|dpi|rpm|mhz|ghz)+|(?:ipx?|ddr|usb|hdmi|wifi|bluetooth|pcie?|rtx|gtx|rx|core|ryzen|intel|lga)\w*|i\d\d{4,5}\w*)$/.test(clean) ? [clean] : []; };
const titleCodes = (value: string) => new Set((value.match(/[a-z0-9]+(?:[-/._][a-z0-9]+)*/gi) ?? []).flatMap(modelCode));
const specValue = (spec: Spec) => String(spec.display ?? spec.value_text ?? spec.value ?? "").trim();

export function sameAmazonProduct(product: CatalogIdentity, listing: Omit<AmazonListing, "url" | "price">): { same: boolean; reason: string } {
  const no = (reason: string) => ({ same: false, reason });
  const pick = (pattern: RegExp) => product.specs.filter(spec => pattern.test(words(`${spec.keySlug ?? ""} ${spec.name ?? ""}`))).map(specValue).filter(Boolean);
  const brand = words(product.brand), listed = words(listing.brand);
  if (!brand || /^(?:generico|generic|sem marca)$/.test(brand) || (brand !== listed && !` ${listed} `.includes(` ${brand} `) && !` ${brand} `.includes(` ${listed} `)) || !listed) return no("marca");
  if (!(listing.units <= 1)) return no("quantidade");
  if (!same(editions(product.name), editions(listing.title))) return no("edição");
  if (supply(product.name) !== supply(listing.title)) return no("fonte");
  const gtins = new Set(pick(/\b(?:ean|gtin|upc)\b/).flatMap(value => value.split(/\D+/)).filter(validGtin).map(value => value.padStart(14, "0")));
  const listedGtins = new Set(listing.eans.filter(validGtin).map(value => value.padStart(14, "0")));
  const sameGtin = meets(gtins, listedGtins);
  if (gtins.size && listedGtins.size && !sameGtin) return no("código de barras");
  const own = colors(product.name), color = own.size ? own : colors(pick(/^(?:cor )?cor\b/).join(" ")), other = colors(`${listing.color} `), listedColor = other.size ? other : colors(listing.title);
  if (color.size && !(listedColor.size && [...listedColor].every(value => color.has(value)))) return no("cor");
  const nameVolts = voltages(product.name), volts = nameVolts.size ? nameVolts : voltages(pick(/^(?:voltagem|tensao)(?: voltagem| tensao)?$/).map(value => /^\d+$/.test(value) ? `${value}V` : value).join(" ")), listedVolts = voltages(listing.title);
  if (!same(volts, listedVolts) && !(sameGtin && (!volts.size || !listedVolts.size))) return no("voltagem");
  for (const unit of UNITS) {
    const left = measures(product.name, unit), right = measures(listing.title, unit);
    if (left.size && right.size && !same(left, right)) return no(`medida ${unit[0]}`);
    if (unit[0] === "gb" && left.size !== right.size) return no("capacidade");
  }
  if (sameGtin) return { same: true, reason: "código de barras idêntico" };
  const declared = new Set(pick(/\b(?:mpn|modelo|model|codigo do fabricante|part number)\b/).flatMap(modelCode)), listedDeclared = new Set([listing.model, listing.partNumber].flatMap(modelCode));
  const all = new Set([...declared, ...titleCodes(product.name)]), listedAll = new Set([...listedDeclared, ...titleCodes(listing.title)]);
  const match = [...all].find(value => listedAll.has(value) && (declared.has(value) || listedDeclared.has(value)));
  if (match) return { same: true, reason: `modelo idêntico (${match})` };
  // Sellers often leave the model field empty. Both titles must then carry exactly the same long
  // codes, none of them contradicted by a declared one; short codes may name just a processor.
  const left = titleCodes(product.name), right = titleCodes(listing.title);
  if (left.size && !listedDeclared.size && same(left, right) && [...left].every(value => /^[a-z]/.test(value) && value.length >= 8)) return { same: true, reason: `código idêntico nos títulos (${[...left].join(", ")})` };
  return no("modelo não confirmado");
}

export type Substitute = AmazonListing & { reason: string; store: string };
export async function findAmazonSubstitute(db: Firestore, productId: string, offerId: string, search = searchAmazonListings): Promise<Substitute | null> {
  const data = (await db.doc(`products/${productId}`).get()).data();
  const offers = (Array.isArray(data?.offers) ? data.offers : []) as Record<string, unknown>[], offer = offers.find(item => String(item.id) === offerId);
  if (!data || !offer) return null;
  const product: CatalogIdentity = { name: String(data.name ?? ""), brand: String(data.brandName ?? ""), category: String(data.categorySlug ?? ""), specs: Array.isArray(data.specs) ? data.specs : [] };
  const stored = Number(offer.price), used = offers.map(item => `${item.url} ${item.external_id}`).join(" ");
  const candidates = (await search(product.name)).flatMap(listing => {
    const { same: equal, reason } = sameAmazonProduct(product, listing);
    // A price far from the previous one suggests a part, a bundle or a wrong listing.
    const plausible = !(stored > 0) || listing.price >= stored * 0.5 && listing.price <= stored * 2;
    return equal && plausible && !used.includes(listing.asin) ? [{ ...listing, reason, store: String(offer.storeId ?? offer.store) }] : [];
  }).sort((a, b) => a.price - b.price);
  for (const candidate of candidates) {
    const owner = (await db.doc(`adminImportSources/amazon-${candidate.asin}`).get()).data()?.productId;
    if (!owner || owner === productId) return candidate;
  }
  return null;
}

export async function replaceAmazonListing(db: Firestore, productId: string, offerId: string, expectedUrl: string, substitute: Substitute) {
  await db.runTransaction(async tx => {
    const ref = db.doc(`products/${productId}`), mapping = db.doc(`adminImportSources/amazon-${substitute.asin}`);
    const data = (await tx.get(ref)).data(), owner = (await tx.get(mapping)).data()?.productId;
    const offers = (Array.isArray(data?.offers) ? data.offers : []).map((item: Record<string, unknown>) => ({ ...item })), offer = offers.find((item: Record<string, unknown>) => String(item.id) === offerId);
    if (!data || !offer || offer.url !== expectedUrl || owner && owner !== productId) throw new AdminError("A oferta mudou durante a consulta. Atualize a lista.", 409);
    const at = Timestamp.now(), date = at.toDate().toISOString(), cents = Math.round(substitute.price * 100), previous = { url: offer.url, externalId: offer.external_id ?? null, priceCents: offer.priceCents ?? null, variantName: offer.variantName ?? null };
    Object.assign(offer, { url: substitute.url, external_id: substitute.asin, variantName: substitute.title.slice(0, 300), price: substitute.price, priceCents: cents, priceCondition: "standard", is_available: true, unavailableSince: null, priceCheckedAt: at });
    const prices = offers.filter((item: Record<string, unknown>) => item.is_available === true && Number(item.priceCents) > 0).map((item: Record<string, unknown>) => Number(item.priceCents));
    tx.update(ref, { offers, bestPriceCents: Math.min(...prices), adminRevision: (Number(data.adminRevision) || 0) + 1, updatedAt: at, updated_at: date });
    tx.set(mapping, { productId, externalId: substitute.asin, updatedAt: date }, { merge: true });
    tx.create(db.collection("priceHistory").doc(), { productSlug: productId, offerId, storeId: substitute.store, store: offer.store ?? offer.storeId, priceCents: cents, price: substitute.price, priceCondition: "standard", previousPriceCents: previous.priceCents, recorded_at: date, source: "amazon-substitute" });
    // Keeps the replaced listing so that the swap can be undone.
    tx.create(db.collection("adminAudit").doc(), { action: "offer.amazon-substitute", productId, offerId, name: String(data.name ?? productId), previous, replacement: { url: substitute.url, externalId: substitute.asin, priceCents: cents, reason: substitute.reason }, actorUid: "amazon-sync", actorEmail: "", createdAt: at });
  });
}
