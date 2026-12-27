import { publicProductSlug, type Product } from "./product-model";
import { purchaseOffers } from "./product-offers";
import { displayName, productFacts, type ProductFact } from "./product-facts";

/**
 * Server-side catalog filtering for category and catalog pages. Pages receive a
 * single page of cards plus facet counts instead of the whole catalog.
 */
export type ListingQuery = {
  q?: string; category?: string; brands?: string[]; stores?: string[];
  min?: number | null; max?: number | null; multiStore?: boolean;
  sort?: "relevance" | "price" | "price-desc" | "stores" | "name"; page?: number; size?: number;
};
export type ListingCard = {
  id: string; slug: string; name: string; shortName: string; facts: ProductFact[]; brand: string; category: string; imageUrl: string | null; imageAlt?: string | null;
  price: number | null; storeCount: number; specCount: number;
  offer: { id: string; store: string; url: string; price: number | null; priceCondition?: string; priceFrom?: boolean } | null;
};
export type Facet = { value: string; count: number };
export type Listing = {
  products: ListingCard[]; total: number; page: number; pages: number; size: number;
  facets: { categories: Facet[]; brands: Facet[]; stores: Facet[]; price: { min: number; max: number; steps: number[] } | null };
};

const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const LISTING_SORTS = ["relevance", "price", "price-desc", "stores", "name"] as const;

export function parseListingQuery(params: URLSearchParams, defaults: Partial<ListingQuery> = {}): ListingQuery {
  const list = (key: string) => (params.get(key) ?? "").split(",").map(item => item.trim()).filter(Boolean).slice(0, 30);
  const amount = (key: string) => { const value = Number(params.get(key)); return params.has(key) && Number.isFinite(value) && value >= 0 ? value : null; };
  const sort = params.get("ordem") as ListingQuery["sort"];
  const page = Number(params.get("pagina"));
  return {
    ...defaults,
    q: (params.get("q") ?? defaults.q ?? "").slice(0, 120),
    category: params.get("categoria") || defaults.category || "",
    brands: params.has("marca") ? list("marca") : defaults.brands ?? [],
    stores: params.has("loja") ? list("loja") : defaults.stores ?? [],
    min: amount("min"), max: amount("max"),
    multiStore: params.get("lojas") === "2",
    sort: sort && (LISTING_SORTS as readonly string[]).includes(sort) ? sort : defaults.sort ?? "relevance",
    page: Number.isInteger(page) && page > 0 && page < 10000 ? page : 1,
  };
}

export function listingCard(product: Product): ListingCard {
  const offers = purchaseOffers(product), best = offers[0];
  return {
    id: product.id, slug: publicProductSlug(product.id), name: product.name, shortName: displayName(product.name), facts: productFacts(product), brand: product.brand, category: product.category,
    imageUrl: product.imageUrl, imageAlt: product.imageAlt, price: best?.price ?? product.price,
    storeCount: new Set(offers.map(offer => offer.store)).size, specCount: product.specCount ?? product.specs.length,
    offer: best?.url ? { id: best.id, store: best.store, url: best.url, price: best.price, priceCondition: best.priceCondition, ...(best.priceFrom ? { priceFrom: true } : {}) } : null,
  };
}

function count(values: string[]): Facet[] {
  const totals = new Map<string, number>();
  for (const value of values) if (value) totals.set(value, (totals.get(value) ?? 0) + 1);
  return [...totals].map(([value, total]) => ({ value, count: total })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "pt-BR"));
}

export function catalogListing(catalog: Product[], query: ListingQuery): Listing {
  const size = Math.min(Math.max(query.size ?? 24, 1), 60);
  const tokens = fold(query.q ?? "").split(/\s+/).filter(Boolean);
  const brands = new Set(query.brands ?? []), stores = new Set(query.stores ?? []);
  const items = catalog.filter(product => !product.identityReviewRequired).map(product => ({ product, card: listingCard(product), stores: purchaseOffers(product).map(offer => offer.store) })).filter(item => item.card.offer);
  const matchesText = (item: typeof items[number]) => !tokens.length || tokens.every(token => fold(`${item.product.name} ${item.product.brand}`).includes(token));
  const matchesCategory = (item: typeof items[number]) => !query.category || item.product.category === query.category;
  const matchesBrand = (item: typeof items[number]) => !brands.size || brands.has(item.product.brand);
  const matchesStore = (item: typeof items[number]) => !stores.size || item.stores.some(store => stores.has(store));
  const matchesPrice = (item: typeof items[number]) => (query.min == null || (item.card.price ?? -1) >= query.min) && (query.max == null || (item.card.price ?? Infinity) <= query.max);
  const matchesMulti = (item: typeof items[number]) => !query.multiStore || item.card.storeCount > 1;
  const base = items.filter(item => matchesText(item) && matchesPrice(item) && matchesMulti(item));
  // Each facet counts with every other filter applied, so options never lead to zero results.
  const facets = {
    categories: count(base.filter(item => matchesBrand(item) && matchesStore(item)).map(item => item.product.category)),
    brands: count(base.filter(item => matchesCategory(item) && matchesStore(item)).map(item => item.product.brand)),
    stores: count(base.filter(item => matchesCategory(item) && matchesBrand(item)).flatMap(item => [...new Set(item.stores)])),
    price: null as Listing["facets"]["price"],
  };
  const matched = base.filter(item => matchesCategory(item) && matchesBrand(item) && matchesStore(item));
  const prices = items.filter(item => matchesCategory(item) && matchesText(item)).map(item => item.card.price).filter((price): price is number => price != null);
  if (prices.length) {
    // Quartile cut points, rounded to friendly values, so each price range holds a similar share of products.
    const sorted = [...prices].sort((a, b) => a - b), at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
    const friendly = (value: number) => value >= 1000 ? Math.round(value / 100) * 100 : value >= 100 ? Math.round(value / 10) * 10 : Math.round(value);
    const steps = [...new Set([at(0.25), at(0.5), at(0.75)].map(friendly))].filter(step => step > sorted[0] && step < sorted[sorted.length - 1]);
    facets.price = { min: Math.floor(sorted[0]), max: Math.ceil(sorted[sorted.length - 1]), steps };
  }
  const score = (item: typeof items[number]) => (tokens.length && fold(item.product.name).startsWith(tokens[0]) ? 4 : 0) + Math.min(item.card.storeCount, 5) + Math.min(item.card.specCount, 60) / 30 + (item.card.imageUrl ? 1 : 0);
  const sorted = [...matched].sort((a, b) => {
    if (query.sort === "price") return (a.card.price ?? Infinity) - (b.card.price ?? Infinity);
    if (query.sort === "price-desc") return (b.card.price ?? 0) - (a.card.price ?? 0);
    if (query.sort === "stores") return b.card.storeCount - a.card.storeCount || (a.card.price ?? Infinity) - (b.card.price ?? Infinity);
    if (query.sort === "name") return a.product.name.localeCompare(b.product.name, "pt-BR");
    return score(b) - score(a) || a.product.name.localeCompare(b.product.name, "pt-BR");
  });
  const pages = Math.max(1, Math.ceil(sorted.length / size));
  const page = Math.min(query.page ?? 1, pages);
  return { products: sorted.slice((page - 1) * size, page * size).map(item => item.card), total: sorted.length, page, pages, size, facets };
}
