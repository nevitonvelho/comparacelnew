import { purchaseOffers } from '../../../lib/product-offers';
import { publicProductSlug, type Product } from '../../../lib/product-model';

export type HomeProduct = Product & { href: string; bestOffer: Product['offers'][number]; slug: string };
export const siteOrigin = process.env.SITE_ORIGIN || import.meta.env.SITE_ORIGIN || 'https://comparacel.com.br';
export const siteLink = (path: string) => path;

function visible(product: Product): HomeProduct | null {
  if (product.identityReviewRequired || !product.imageUrl) return null;
  const bestOffer = purchaseOffers(product)[0];
  if (!bestOffer) return null;
  const slug = publicProductSlug(product.id);
  return { ...product, price: bestOffer.price, bestOffer, slug, href: siteLink('/produto/' + slug) };
}

async function load(): Promise<HomeProduct[]> {
  const { getProducts } = await import('./public-data');
  const products = await getProducts();
  return products.map(visible).filter((p): p is HomeProduct => p !== null);
}

export async function getHomeProducts() { return load(); }

export function homeSelection(products: HomeProduct[]) {
  const rank = [...products].sort((a, b) => (Number(b.score.replace(',', '.')) || 0) - (Number(a.score.replace(',', '.')) || 0));
  const used = new Set<string>();
  const find = (test: (p: HomeProduct) => boolean) => {
    const item = rank.find(p => !used.has(p.id) && test(p));
    if (item) used.add(item.id);
    return item;
  };
  const preferences = [
    (p: HomeProduct) => p.category === 'celulares' && /iphone/i.test(p.name),
    (p: HomeProduct) => p.category === 'celulares' && /samsung|galaxy/i.test(p.name),
    (p: HomeProduct) => p.category === 'notebooks',
    (p: HomeProduct) => p.category === 'fones-de-ouvido',
    (p: HomeProduct) => p.category === 'televisoes',
    (p: HomeProduct) => /air\s?fryer|fritadeira|cafeteira|micro.ondas|geladeira/i.test(p.name),
  ];
  const chosen = preferences.map(test => find(test));
  return chosen.map(item => item ?? find(() => true)).filter((p): p is HomeProduct => Boolean(p));
}

export function storeLogo(name: string) {
  const normalized = name.toLowerCase();
  if (normalized.includes('amazon')) return '/brand/amazon.svg';
  if (/mercado\s?livre/.test(normalized)) return '/brand/mercadolivre.svg';
  if (/kabum/.test(normalized)) return '/brand/kabum.svg';
  if (/magalu|magazine luiza/.test(normalized)) return '/brand/magalu.svg';
  if (/shopee/.test(normalized)) return '/brand/shopee.svg';
  if (/gigantec/.test(normalized)) return '/brand/gigantec.svg';
  if (/benoit/.test(normalized)) return '/brand/benoit.svg';
  if (/\barno\b/.test(normalized)) return '/brand/arno.svg';
  return null;
}

export const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: Number.isInteger(value) ? 0 : 2 }).format(value);

export const getCatalogProducts = getHomeProducts;
