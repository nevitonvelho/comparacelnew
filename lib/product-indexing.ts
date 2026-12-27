import { publicProductSlug, specHasValue, type Product } from "./product-model";
import { purchaseOffers } from "./product-offers";

/**
 * Which product pages are offered to search engines. A comparison site earns
 * its place in search by comparing: a page with a single store mirrors that
 * store's listing, and thousands of them read as thin affiliate content (the
 * AdSense "low value content" rejection). Such pages stay on the site and in
 * internal navigation, but are kept out of the index unless they already
 * attract searches or belong to the audience's core categories. Pages with
 * neither their own text nor a usable spec sheet stay out until completed.
 */
export const CORE_CATEGORIES = new Set(["geladeiras", "fogoes", "maquinas-de-lavar", "ar-condicionado", "micro-ondas", "cafeteiras", "liquidificador", "aspirador-de-po"]);
export const MIN_BRAND_PRODUCTS = 3;
// "Genérico" groups unbranded products; nobody searches for it as a brand.
export const brandSearchable = (slug: string) => slug !== 'generico';

export function productStoreCount(product: Pick<Product, "offers" | "identityReviewRequired">) {
  return new Set(purchaseOffers(product).map(offer => offer.store)).size;
}

export const MIN_OWN_WORDS = 80;
export const MIN_SHEET_SPECS = 8;

/** Words written for this product (description, buying notes and editorial sections), not counting the spec sheet or store titles. */
export function productOwnWords(product: Pick<Product, "description" | "highlights" | "seoSections">) {
  return [product.description ?? "", ...(product.highlights ?? []).map(item => item.text), ...(product.seoSections ?? []).map(item => `${item.heading} ${item.body}`)].join(" ").split(/\s+/).filter(Boolean).length;
}
/** Neither its own text nor a usable spec sheet: nothing here that the store page does not already say. */
export function thinProduct(product: Pick<Product, "description" | "highlights" | "seoSections" | "specs">) {
  return productOwnWords(product) < MIN_OWN_WORDS && (product.specs ?? []).filter(spec => specHasValue(spec.display) && spec.display.trim() !== "—").length < MIN_SHEET_SPECS;
}

/** `searchPaths` is null when search data is unavailable: then nothing is dropped. */
export function productIndexable(product: Pick<Product, "id" | "category" | "offers" | "identityReviewRequired" | "specs" | "description" | "highlights" | "seoSections">, searchPaths: Set<string> | null) {
  if (product.identityReviewRequired || thinProduct(product)) return false;
  if (!searchPaths) return true;
  if (productStoreCount(product) >= 2 || CORE_CATEGORIES.has(product.category)) return true;
  return searchPaths.has(`/produto/${publicProductSlug(product.id)}`) || searchPaths.has(`/produto/${product.id}`);
}
