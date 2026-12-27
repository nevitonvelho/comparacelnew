import { categoryNames, publicProductSlug, type Product } from "./product-model";
import { purchaseOffers } from "./product-offers";
import { displayName, productFacts } from "./product-facts";
import { MIN_OWN_WORDS, productOwnWords, thinProduct } from "./product-indexing";
import { unifiedPriceHistory, type PriceHistoryPoint } from "./price-history";

export type ProductOverview = { paragraphs: string[]; peers: { href: string; name: string; price: number }[]; peersLabel: string };

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const day = (value: string) => new Date(value).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
const price = (product: Product) => purchaseOffers(product)[0]?.price ?? null;

/** Summary for products without their own text, using only recorded specs and prices. Returns null when there is too little data to say anything. */
export function productOverview(product: Product, catalog: Product[], history: PriceHistoryPoint[]): ProductOverview | null {
  if (product.identityReviewRequired || productOwnWords(product) >= MIN_OWN_WORDS || thinProduct(product)) return null;
  const facts = productFacts(product, 6), offers = purchaseOffers(product), best = offers[0];
  if (facts.length < 2 || best?.price == null) return null;
  const category = (categoryNames[product.category] ?? product.category.replace(/-/g, " ")).toLocaleLowerCase("pt-BR");
  const paragraphs = [`Principais dados da ficha técnica: ${facts.map(fact => `${fact.label}: ${fact.value}`).join("; ")}.`];

  const others = catalog.filter(item => item.id !== product.id && item.category === product.category && !item.identityReviewRequired).map(item => ({ item, price: price(item) })).filter((entry): entry is { item: Product; price: number } => entry.price != null);
  const prices = others.map(entry => entry.price).sort((a, b) => a - b);
  let position = `O menor preço registrado ${best.priceFrom ? "começa em" : "é"} ${money(best.price)}, na loja ${best.store}${best.priceUpdatedAt ? `, coletado em ${day(best.priceUpdatedAt)}` : ""}.`;
  if (prices.length >= 8) {
    const cheaper = prices.filter(value => value < best.price!).length;
    position += ` Dos outros ${prices.length} produtos da categoria ${category} com preço no Comparacel, ${cheaper ? cheaper : "nenhum"} ${cheaper > 1 ? "custam" : "custa"} menos.`;
  }
  paragraphs.push(position);

  const daily = unifiedPriceHistory(history);
  if (daily.length >= 5) {
    const values = daily.map(point => point.price), low = Math.min(...values), high = Math.max(...values), first = day(daily[0].date);
    paragraphs.push(low === high ? `O preço ficou em ${money(low)} em todos os ${daily.length} dias com registro desde ${first}.` : `Em ${daily.length} dias com registro desde ${first}, o menor preço diário variou de ${money(low)} a ${money(high)}.`);
  }
  paragraphs.push("Este resumo usa apenas a ficha técnica e os preços registrados. O Comparacel não testou o produto.");

  // Same key spec (screen size, capacity, power...): the closest alternatives by what the buyer filters on.
  const key = facts[0];
  const peers = others.filter(({ item }) => productFacts(item, 6).some(fact => fact.label === key.label && fact.value === key.value)).sort((a, b) => Math.abs(a.price - best.price!) - Math.abs(b.price - best.price!)).slice(0, 3)
    .map(({ item, price }) => ({ href: `/produto/${publicProductSlug(item.id)}`, name: displayName(item.name), price }));
  return { paragraphs, peers, peersLabel: `Outros com ${key.label}: ${key.value}` };
}
