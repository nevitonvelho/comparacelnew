import { publicProductSlug, categoryNames, type Product } from "./product-model";
import { purchaseOffers } from "./product-offers";
import { validGtin } from "./product-identity";

export const siteUrl = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://comparacel.com.br").origin;
export const siteName = "Comparacel";
export const absoluteUrl = (path: string) => new URL(path, siteUrl).href;
export function conciseTitle(value: string, limit = 52): string {
  const clean = value.replace(/\s*\|\s*(?:Blog )?Comparacel$/i, '').replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) return clean;
  const prefix = clean.slice(0, limit + 1);
  return prefix.slice(0, prefix.lastIndexOf(' ') > limit / 2 ? prefix.lastIndexOf(' ') : limit).replace(/[,:;—–-]+$/, '').trim();
}
export function productSearchTitle(product: Product): string {
  // Keep the actual model/variant visible even when authored SEO titles repeat.
  const name = product.name.replace(/\s+/g, ' ').trim();
  if(name.length <= 52)return name.length < 30 ? conciseTitle(`${name}: preços e ofertas`) : name;
  const variants = product.familyGrouped ? [] : [...new Set(name.match(/\b\d+(?:[.,]\d+)?\s*(?:GB|TB|V)\b/gi) || [])];
  const model = product.specs?.find(spec => /^(modelo|model|código do modelo)$/i.test(spec.name))?.display;
  const codes = name.match(/\b(?=[a-z0-9-]*[a-z])(?=[a-z0-9-]*\d)[a-z0-9]+(?:-[a-z0-9]+)*\b/gi) || [];
  const code = model && model.length <= 18 && /\d/.test(model) ? model : codes.filter(value => value.length <= 18 && !/^\d+(?:gb|tb|v|g|w|mah|hz|mm|cm|mp|k|l)$/i.test(value)).at(-1);
  const codeSuffix = code && !name.slice(0, 35).toLowerCase().includes(code.toLowerCase()) ? code : '';
  const colors = name.match(/\b(?:midnight black|preto e branco|cinza e branco|branco e cinza|preto|branco|cinza|prata|laranja|lilás|rosa|magenta|uva|marrom|caramelo|navy|azul|vermelho|verde|brown|red|blue|black)\b/gi) || [];
  const sku = name.match(/\s-\s*(\d{3,}(?:-\d+)?)\s*$/)?.[1];
  const details = [sku || codeSuffix, colors.at(-1), ...variants].filter(Boolean);
  const suffix = conciseTitle(details.join(' '), 28);
  const identity = suffix ? name.replace(/\b\d+(?:[.,]\d+)?\s*(?:GB|TB|V)\b/gi, '').replace(/\s+/g, ' ').trim() : name;
  const title = [conciseTitle(identity, 52 - (suffix ? suffix.length + 1 : 0)), suffix].filter(Boolean).join(' ');
  return title.length < 30 ? conciseTitle(`${title}: preços e ofertas`) : title;
}
/** A title written by a person is kept whole; the site name goes in only when it fits. */
export function authoredTitle(value: string) {
  const title = value.replace(/\s*\|\s*Comparacel$/i, '').replace(/\s+/g, ' ').trim();
  return title.length + siteName.length + 3 <= 70 ? `${title} | ${siteName}` : title;
}
/** Null when there is none or another product uses the same one, so titles never repeat. */
export function authoredProductTitle(product: Product, products: Product[]): string | null {
  const key = (item: Product) => item.searchTitle?.trim().toLocaleLowerCase('pt-BR');
  if (!key(product) || products.some(item => item.id !== product.id && key(item) === key(product))) return null;
  return authoredTitle(product.searchTitle!);
}
export function pageMetadata(title: string, description: string, path: string, image?: string | null, imageAlt?: string) {
  title = conciseTitle(title);
  const images = [{ url: image || absoluteUrl("/brand/comparacel-social-2026-12.png"), alt: image ? imageAlt || title : siteName }];
  return {
    title, description, alternates: { canonical: absoluteUrl(path) },
    openGraph: { type: "website", locale: "pt_BR", siteName, title: `${title} | ${siteName}`, description, url: absoluteUrl(path), images },
    twitter: { card: "summary_large_image", title: `${title} | ${siteName}`, description, images: images.map(item => item.url) },
  };
}
export function comparisonSearchTitle(a: Product, b: Product) {
  // Preserve both model names; a generic 52-character cut can erase B entirely.
  const name=(product: Product)=>productSearchTitle(product).replace(/: pre[cç]os e ofertas$/i,'');
  return `${name(a)} vs ${name(b)}`;
}
export function comparisonMetadata(a: Product, b: Product, path: string, description: string) {
  const title=comparisonSearchTitle(a,b), metadata=pageMetadata(title,description,path,a.imageUrl,a.imageAlt);
  return {...metadata,title,openGraph:{...metadata.openGraph,title:`${title} | ${siteName}`},twitter:{...metadata.twitter,title:`${title} | ${siteName}`}};
}
export function productDescription(product: Product) {
  if (!purchaseOffers(product).length) return `Ficha técnica de ${product.name}. Sem ofertas disponíveis no momento; confira as especificações cadastradas e outros modelos no Comparacel.`;
  if (product.metaDescription) return product.metaDescription;
  return `Confira preços, ofertas e a ficha técnica de ${product.name}. Compare com outros produtos de ${categoryNames[product.category] ?? product.category} no Comparacel.`;
}
export function productModifiedAt(product: Product, now = Date.now()): string | undefined {
  const dates = [product.updatedAt, ...product.offers.map(offer => offer.priceUpdatedAt)]
    .filter((date): date is string => Boolean(date))
    .map(date => Date.parse(date)).filter(date => Number.isFinite(date) && date <= now);
  return dates.length ? new Date(Math.max(...dates)).toISOString() : undefined;
}
export function productSchema(product: Product) {
  const offers = purchaseOffers(product);
  // A family page can combine capacities, colors or voltages. A single GTIN
  // and AggregateOffer would incorrectly describe those as one exact product.
  const gtins = new Map<string, string>();
  if (!product.familyGrouped) for (const spec of product.specs ?? []) {
    const label = `${spec.slug ?? ""} ${spec.name}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (!/\b(?:ean|gtin(?:8|12|13|14)?|upc|barcode|codigo de barras)\b/.test(label)) continue;
    const value = spec.display.trim().replace(/[\s-]/g, "");
    if (validGtin(value)) gtins.set(value.padStart(14, "0"), value);
  }
  const gtin = gtins.size === 1 ? [...gtins.values()][0] : undefined;
  return {
    "@context": "https://schema.org", "@type": "Product", "@id": `${absoluteUrl(`/produto/${publicProductSlug(product.id)}`)}#product`,
    name: product.name, url: absoluteUrl(`/produto/${publicProductSlug(product.id)}`), description: productDescription(product),
    ...(product.brand?.trim() && product.brand !== "—" ? { brand: { "@type": "Brand", name: product.brand } } : {}),
    ...(product.imageUrl ? { image: [product.imageUrl] } : {}),
    ...(gtin ? { [`gtin${gtin.length}`]: gtin } : {}),
    ...(!product.familyGrouped ? {additionalProperty:(product.specs ?? []).filter(spec=>spec.display?.trim() && spec.display!=='—' && !/^(ean|gtin|upc|mpn|sku|asin)$/i.test(spec.slug)).map(spec=>({'@type':'PropertyValue',name:spec.name,value:spec.display}))} : {}),
    ...(!product.familyGrouped && offers.length ? { offers: { "@type": "AggregateOffer", priceCurrency: "BRL", lowPrice: Math.min(...offers.map(offer => offer.price!)), highPrice: Math.max(...offers.map(offer => offer.price!)), offerCount: offers.length, offers: offers.filter(offer => !offer.priceFrom).map(offer => ({ "@type": "Offer", url: offer.url, price: offer.price, priceCurrency: "BRL", seller: { "@type": "Organization", name: offer.store } })) } } : {}),
  };
}
export function breadcrumbs(items: { name: string; path: string }[]) {
  return { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, item: absoluteUrl(item.path) })) };
}
export const serializeJsonLd = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

const titleGroupsCache = new WeakMap<Product[], Map<string, Product[]>>();
export function uniqueProductSearchTitle(product: Product, products: Product[]): string {
  const base = productSearchTitle(product);
  let groups = titleGroupsCache.get(products);
  if (!groups) {
    groups = new Map();
    for (const item of products) {
      const title = productSearchTitle(item);
      const group = groups.get(title) || [];
      group.push(item); groups.set(title, group);
    }
    titleGroupsCache.set(products, groups);
  }
  const peers = (groups.get(base) || []).filter(item => item.id !== product.id);
  if (!peers.length) return base;
  const words = (value: string) => value.toLocaleLowerCase('pt-BR').match(/[\p{L}\d]+(?:[.-][\p{L}\d]+)*/gu) || [];
  const otherWords = peers.map(item => new Set(words(item.name)));
  const distinct = words(product.name).filter(word => word.length > 2 && otherWords.every(set => !set.has(word)));
  // Prefer a real distinguishing feature. Identical imported names retain their
  // existing catalogue reference instead of inventing a capacity or model.
  const reference = publicProductSlug(product.id).slice(-8);
  const suffix = distinct.length ? conciseTitle(distinct.join(' '), 20) : `ref. ${reference}`;
  return `${conciseTitle(base, 51 - suffix.length)} ${suffix}`;
}
