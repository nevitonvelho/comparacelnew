import "server-only";
import { cache } from "@/lib/server-cache";
import { createCatalogSnapshot } from "./catalog-snapshot";
import { catalogSummary } from "./catalog-summary";
import { FieldPath } from "firebase-admin/firestore";
import { unstable_cache, revalidateTag, revalidatePath } from "@/lib/server-cache";
import { PUBLIC_CATALOG_TAG, publicCacheOptions } from "./public-cache";
import { getAdminDatabase } from "./firebase/admin";
import { productFromData, PUBLIC_PRODUCT_FIELDS } from "./product-data";
import { hasActiveOffer } from "./product-offers";
import { publicProductSlug, comparisonSlug, type Product } from "./product-model";

// Explicit Data Cache works with the existing dynamic layout, without enabling
// Cache Components (which would change routing behavior throughout the app).
export function invalidateServerCatalog() {
  catalogSnapshot.clear();
  revalidateTag(PUBLIC_CATALOG_TAG, { expire: 0 });
  // Includes cached 404s for newly created product/category URLs.
  revalidatePath("/", "layout");
  revalidatePath("/sitemap.xml");
}
// Batch price updates write an offer every few seconds; clearing every cache on each
// write made the whole site re-read the catalog continuously. Coalesce them into one
// invalidation per interval (product pages show the new price within a minute).
let deferredInvalidation: ReturnType<typeof setTimeout> | undefined;
export function invalidateServerCatalogSoon(delay = 60_000) {
  if (deferredInvalidation) return;
  deferredInvalidation = setTimeout(() => { deferredInvalidation = undefined; invalidateServerCatalog(); }, delay);
}
// Keep each entry below Next.js' 2 MB Data Cache limit.
const readProductBatch = unstable_cache(async (after: string) => {
  let query = getAdminDatabase().collection("products").where("isActive", "==", true)
    .select(...PUBLIC_PRODUCT_FIELDS).orderBy(FieldPath.documentId()).limit(50);
  if (after) query = query.startAfter(after);
  const snapshot = await query.get();
  return {
    products: snapshot.docs.map(doc => productFromData(doc.id, doc.data())),
    next: snapshot.size === 50 ? snapshot.docs[snapshot.docs.length - 1].id : "",
  };
}, ["public-product-batch-mysql-v4"], publicCacheOptions);
const catalogSnapshot = createCatalogSnapshot(async (): Promise<Product[]> => {
  const products: Product[] = [];
  let after = "";
  do {
    const batch = await readProductBatch(after);
    products.push(...batch.products);
    after = batch.next;
  } while (after);
  return products.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
});
export const getServerProducts = cache(async () => (await catalogSnapshot.get()).filter(product=>hasActiveOffer(product) && !product.identityReviewRequired));
export const getServerCatalogSummaries = cache(async () => (await getServerProducts()).map(catalogSummary));
export async function getServerProduct(id: string) {
  return (await catalogSnapshot.get()).find(product => (product.id === id || publicProductSlug(product.id) === id || product.aliases?.includes(id) || product.aliases?.some(alias => publicProductSlug(alias) === id)));
}
const readBrands = unstable_cache(async () => {
  const snapshot = await getAdminDatabase().collection("brands").select("slug", "name").get();
  return snapshot.docs.map(doc => ({ slug: String(doc.data().slug ?? ""), name: String(doc.data().name ?? "") }));
}, ["public-brands-mysql-v2"], publicCacheOptions);
export const getServerBrands = cache(async () => {
  const [brands, products] = await Promise.all([readBrands(), getServerProducts()]);
  return brands.filter(brand => /^[a-z0-9-]+$/.test(brand.slug) && products.some(product => product.brand === brand.name))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
});
export async function getComparisonPair(slug: string) {
  if(slug.length>810 || !/^[a-z0-9-]+$/.test(slug))return null;
  const ids=slug.split('-vs-');
  if(ids.length!==2 || ids[0]===ids[1])return null;
  const products=await catalogSnapshot.get();
  const find=async(id:string)=>products.find(product=>product.id===id || publicProductSlug(product.id)===id || product.aliases?.includes(id)) ?? (await import('./server-product')).readServerProduct(id);
  const [a,b]=await Promise.all(ids.map(find));
  return a && b && a.id!==b.id && a.category===b.category ? {a,b,slug:comparisonSlug([a.id,b.id])} : null;
}
