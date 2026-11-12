import { publicProductSlug, type Product } from "./product-model";
import { purchaseOffers } from "./product-offers";

/**
 * Which product pages are offered to search engines. A comparison site earns
 * its place in search by comparing: a page with a single store mirrors that
 * store's listing, and thousands of them read as thin affiliate content (the
 * AdSense "low value content" rejection). Such pages stay on the site and in
 * internal navigation, but are kept out of the index unless they already
 * attract searches or belong to the audience's core categories.
 */
export const CORE_CATEGORIES = new Set(["geladeiras", "fogoes", "maquinas-de-lavar", "ar-condicionado", "micro-ondas", "cafeteiras", "liquidificador", "aspirador-de-po"]);
export const MIN_BRAND_PRODUCTS = 3;

export function productStoreCount(product: Pick<Product, "offers" | "identityReviewRequired">) {
  return new Set(purchaseOffers(product).map(offer => offer.store)).size;
}

/** `searchPaths` is null when search data is unavailable: then nothing is dropped. */
export function productIndexable(product: Pick<Product, "id" | "category" | "offers" | "identityReviewRequired">, searchPaths: Set<string> | null) {
  if (product.identityReviewRequired) return false;
  if (!searchPaths) return true;
  if (productStoreCount(product) >= 2 || CORE_CATEGORIES.has(product.category)) return true;
  return searchPaths.has(`/produto/${publicProductSlug(product.id)}`) || searchPaths.has(`/produto/${product.id}`);
}
