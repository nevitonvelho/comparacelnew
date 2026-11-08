import { AdminError, slugify, type AdminProduct } from "./admin-model";

export type AwinProgramme = { id: number; name: string; website: string; domains: string[]; currency: string };
export type AwinConnection = AwinProgramme & { storeId: string | null };
export type AwinStatus = { configured: boolean; publisherId: string | null; programmes: AwinConnection[] };

export function awinProgramme(value: unknown): AwinProgramme | null {
  const data = value as Record<string, unknown> | null;
  if (!data || !Number.isSafeInteger(data.id) || Number(data.id) <= 0 || data.status !== "Active" || typeof data.name !== "string" || !Array.isArray(data.validDomains)) return null;
  const domains = data.validDomains.flatMap(item => {
    const domain = typeof item?.domain === "string" ? item.domain.toLowerCase() : "";
    return /^(?:\*\.)?[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(domain) ? [domain] : [];
  });
  let website: URL;
  try { website = new URL(String(data.displayUrl)); } catch { return null; }
  const result = { id: Number(data.id), name: data.name.replace(/\s+BR$/i, "").slice(0, 120), website: website.href, domains, currency: String(data.currencyCode ?? "") };
  try { awinDestination(website.href, result); } catch { return null; }
  return result;
}

export function awinDestination(value: unknown, programme: AwinProgramme): string {
  try {
    if (typeof value !== "string" || value.length > 1600) throw new Error();
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port || !programme.domains.some(domain => domain.startsWith("*.") ? url.hostname.endsWith(domain.slice(1)) && url.hostname !== domain.slice(2) : url.hostname === domain)) throw new Error();
    return url.href;
  } catch { throw new AdminError("Use a URL https de um produto da loja selecionada."); }
}

export function awinTrackingUrl(value: unknown, publisherId: string, programme: AwinProgramme, destination: string): string {
  try {
    if (typeof value !== "string" || value.length > 2000) throw new Error();
    const url = new URL(value);
    if (url.protocol !== "https:" || !["www.awin1.com", "awin1.com"].includes(url.hostname) || url.username || url.password || url.port || url.pathname !== "/cread.php"
      || url.searchParams.getAll("awinmid").length !== 1 || url.searchParams.get("awinmid") !== String(programme.id)
      || url.searchParams.getAll("awinaffid").length !== 1 || url.searchParams.get("awinaffid") !== publisherId
      || url.searchParams.getAll("ued").length !== 1 || awinDestination(url.searchParams.get("ued"), programme) !== destination) throw new Error();
    return url.href;
  } catch { throw new AdminError("O link Awin não corresponde à sua conta, à loja ou ao produto. Gere o link novamente."); }
}

export function awinStoreSlug(programme: AwinProgramme) { return slugify(programme.name); }

export function mergeAwinOffer(product: AdminProduct, offer: { id: string; storeId: string; url: string; price: unknown; revision: unknown }): AdminProduct {
  if (!Number.isInteger(offer.revision) || offer.revision !== product.revision) throw new AdminError("A ficha foi alterada. Atualize a lista e selecione o produto novamente.", 409);
  if (typeof offer.price !== "number" || !Number.isFinite(offer.price) || offer.price <= 0 || offer.price > 100000000) throw new AdminError("Informe o preço atual do anúncio, em reais.");
  const previous = product.offers.find(item => item.id === offer.id || item.storeId === offer.storeId && item.url === offer.url);
  const updated = { id: previous?.id ?? offer.id, storeId: offer.storeId, url: offer.url, price: Math.round(offer.price * 100) / 100, available: true };
  return { ...product, offers: [...product.offers.filter(item => item.id !== updated.id), updated] };
}
