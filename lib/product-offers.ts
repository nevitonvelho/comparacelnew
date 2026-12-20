import type { Product, Offer } from "./product-model";

function isWebUrl(value: string | null) {
  try { const url=new URL(value ?? ""); return ["https:","http:"].includes(url.protocol) && !url.username && !url.password; } catch { return false; }
}
// The site works only with these stores. The link's host decides, not the store
// name, so a network redirect (Awin) labelled with any store never qualifies.
const PARTNER_HOSTS = ["amazon.com.br", "amzn.to", "mercadolivre.com.br", "mercadolivre.com", "meli.la", "shopee.com.br", "shope.ee", "shp.ee"];
export function isPartnerOfferUrl(value: string | null) {
  if (!isWebUrl(value)) return false;
  const host = new URL(value!).hostname.toLowerCase();
  return PARTNER_HOSTS.some(partner => host === partner || host.endsWith(`.${partner}`));
}
function isActiveOffer(offer: Offer) {
  return offer.available && isPartnerOfferUrl(offer.url) && typeof offer.price === "number" && Number.isFinite(offer.price) && offer.price > 0;
}

export function hasActiveOffer(product: Pick<Product, "offers" | "identityReviewRequired">): boolean {
  return !product.identityReviewRequired && product.offers.some(isActiveOffer);
}

// An accessory matched to the wrong sheet (e.g. a R$ 57 water filter on a R$ 6.000
// fridge) must not become the headline price. Cheaper capacities or versions grouped
// in one sheet sit well above this ratio, so only near-certain mismatches are hidden.
const ACCESSORY_PRICE_RATIO = 0.15;
function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
export function withoutMismatchedAccessories(offers: Offer[]): Offer[] {
  const sorted = [...offers].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  while (sorted.length >= 2 && sorted[0].price! < ACCESSORY_PRICE_RATIO * median(sorted.slice(1).map(offer => offer.price!))) sorted.shift();
  return sorted;
}

// Only offers with a confirmed positive price can monetize public pages.
export function purchaseOffers(product: Pick<Product, "offers" | "identityReviewRequired">): Offer[] {
  return withoutMismatchedAccessories((product.identityReviewRequired ? [] : product.offers).filter(isActiveOffer));
}

export function offerCta(store: string) {
  const normalized = store.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (normalized === "shopee") return "Ver oferta na Shopee";
  if (normalized === "mercadolivre") return "Ver oferta no Mercado Livre";
  if (["amazon", "amazonbrasil", "amazoncombr"].includes(normalized)) return "Conferir preço na Amazon";
  return `Ver oferta em ${store}`;
}

export function lowestOfferPrice(offers: Offer[]) {
  const prices = offers.flatMap(offer => offer.price === null ? [] : [offer.price]);
  return prices.length ? Math.min(...prices) : null;
}
