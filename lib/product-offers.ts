import type { Product, Offer } from "./product-model";

function isWebUrl(value: string | null) {
  try { const url=new URL(value ?? ""); return ["https:","http:"].includes(url.protocol) && !url.username && !url.password; } catch { return false; }
}
function isActiveOffer(offer: Offer) {
  return offer.available && isWebUrl(offer.url) && typeof offer.price === "number" && Number.isFinite(offer.price) && offer.price > 0;
}

export function hasActiveOffer(product: Pick<Product, "offers" | "identityReviewRequired">): boolean {
  return !product.identityReviewRequired && product.offers.some(isActiveOffer);
}

// Only offers with a confirmed positive price can monetize public pages.
export function purchaseOffers(product: Pick<Product, "offers" | "identityReviewRequired">): Offer[] {
  return (product.identityReviewRequired ? [] : product.offers).filter(isActiveOffer).sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
}

export function offerCta(store: string) {
  const normalized = store.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (["magalu", "magazineluiza", "magazinevoce"].includes(normalized)) return "Ver oferta no Magazine Luiza";
  if (normalized === "shopee") return "Ver oferta na Shopee";
  if (normalized === "mercadolivre") return "Ver oferta no Mercado Livre";
  if (["amazon", "amazonbrasil", "amazoncombr"].includes(normalized)) return "Conferir preço na Amazon";
  return `Ver oferta em ${store}`;
}

export function lowestOfferPrice(offers: Offer[]) {
  const prices = offers.flatMap(offer => offer.price === null ? [] : [offer.price]);
  return prices.length ? Math.min(...prices) : null;
}
