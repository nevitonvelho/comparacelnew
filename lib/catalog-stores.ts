import type { Offer, Product } from "./product-model";
import { purchaseOffers } from "./product-offers";

export function catalogStoreKey(offer: Offer) {
  return offer.storeId || offer.store.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
export function catalogStores(products: Product[]) {
  const stores = new Map<string, { id: string; name: string; count: number }>();
  for (const product of products) {
    const counted = new Set<string>();
    for (const offer of purchaseOffers(product)) {
      const id = catalogStoreKey(offer);
      if (counted.has(id)) continue;
      counted.add(id);
      const store = stores.get(id) ?? { id, name: offer.store, count: 0 };
      store.count++;
      stores.set(id, store);
    }
  }
  return [...stores.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
}
export function productsForStore(products: Product[], store: string) {
  if (!store) return products;
  return products.flatMap(product => {
    const offers = purchaseOffers(product).filter(offer => catalogStoreKey(offer) === store);
    return offers.length ? [{ ...product, offers, price: offers[0].price }] : [];
  });
}
