import { historicalModelConflict } from "./product-quality";
import { reconcilePublicSpecs, cleanSpecDisplay } from "./spec-quality";
import type { Product } from "./product-model";
export const PUBLIC_PRODUCT_FIELDS = ["mergedProductIds", "familyGrouped", "familyName", "seo_sections", "seo_links", "image_alt", "name", "description", "meta_title", "meta_title_active", "meta_description", "seo_tags", "brandName", "categorySlug", "overallScore", "bestPriceCents", "imageUrl", "label", "specs", "offers", "highlights", "updatedAt", "updated_at", "isActive"];
function priceDate(value: unknown): string | undefined {
  const stamp = value as { toDate?: () => Date; seconds?: number; _seconds?: number } | null;
  const raw = typeof value === "string" ? value : stamp?.toDate ? stamp.toDate().toISOString() : typeof (stamp?.seconds ?? stamp?._seconds) === "number" ? new Date((stamp!.seconds ?? stamp!._seconds!) * 1000).toISOString() : "";
  return raw && Number.isFinite(Date.parse(raw)) ? new Date(raw).toISOString() : undefined;
}
function text(value: unknown, fallback = "—"): string { return typeof value === "string" && value.trim() ? value : fallback; }
function number(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : null; } catch { return null; }
}
export function productFromData(id: string, data: Record<string, unknown>): Product {
    const price = number(data.bestPriceCents);
    const checked=reconcilePublicSpecs((Array.isArray(data.specs) ? data.specs : []).map((spec: Record<string, unknown>) => ({
        key: `${text(spec.group, "Especificações")}:${text(spec.keySlug)}`, slug: text(spec.keySlug), name: text(spec.name), group: text(spec.group, "Especificações"), order: number(spec.order) ?? 0,
        display: cleanSpecDisplay(text(spec.display)), unit: text(spec.unit, ""), number: number(spec.value_number), higherIsBetter: typeof spec.higherIsBetter === "boolean" ? spec.higherIsBetter : null,
      })).filter(spec => spec.display));
    return {
      identityReviewRequired: historicalModelConflict(id,text(data.familyName || data.name)),
      familyGrouped: data.familyGrouped === true, aliases: Array.isArray(data.mergedProductIds) ? data.mergedProductIds.filter((id): id is string => typeof id === "string") : [],
      updatedAt: priceDate(data.updatedAt ?? data.updated_at), seoTags: Array.isArray(data.seo_tags) ? data.seo_tags.filter((tag): tag is string => typeof tag === "string").slice(0, 8) : [], id, seoSections: Array.isArray(data.seo_sections) ? data.seo_sections : [], seoLinks: Array.isArray(data.seo_links) ? data.seo_links : [], imageAlt: text(data.image_alt, ""), description: text(data.description, ""), metaTitle: text(data.meta_title, ""), ...(data.meta_title_active === true && text(data.meta_title, "") ? { searchTitle: text(data.meta_title, "") } : {}), metaDescription: text(data.meta_description, ""), name: text(data.familyName || data.name).replace(/\(\s*\)|\[\s*\]/g, " ").replace(/\s+/g, " ").replace(/[\s—–,;-]+$/, "").trim(), brand: text(data.brandName), category: text(data.categorySlug, "outros"),
      score: typeof data.overallScore === "number" ? data.overallScore.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—",
      price: price === null ? null : price / 100,
      imageUrl: typeof data.imageUrl === "string" && (data.imageUrl.startsWith("https://firebasestorage.googleapis.com/v0/b/comparacel.firebasestorage.app/o/") || /^https:\/\/api\.comparacel\.com\.br\/api\/v1\/media\/[a-f0-9]{64}$/.test(data.imageUrl) || process.env.NODE_ENV !== "production" && /^http:\/\/(127\.0\.0\.1|localhost):8000\/api\/v1\/media\/[a-f0-9]{64}$/.test(data.imageUrl)) ? data.imageUrl : null,
      label: text(data.label, "Ficha técnica"),
      specs: checked.specs, qualityWarnings: checked.warnings,
      offers: (Array.isArray(data.offers) ? data.offers : []).map((offer: Record<string, unknown>) => ({ variantName: text(offer.variantName, ""), priceCondition: offer.priceCondition === "pix" ? "pix" as const : "standard" as const, ...(offer.priceFrom === true ? { priceFrom: true } : {}), priceUpdatedAt: priceDate(offer.priceCheckedAt), id: String(offer.id), storeId: String(offer.storeId ?? offer.store ?? ""), store: text(offer.storeName), price: number(offer.priceCents) === null ? null : Number(offer.priceCents) / 100, url: safeUrl(offer.url), available: offer.is_available === true })),
      highlights: (Array.isArray(data.highlights) ? data.highlights : []).map((item: Record<string, unknown>) => ({ kind: text(item.kind), text: text(item.text) })),
    };
}
