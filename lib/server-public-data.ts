import "server-only";
import { cache } from "@/lib/server-cache";
import { unstable_cache } from "@/lib/server-cache";
import { getAdminDatabase } from "./firebase/admin";
import { readCategorySettings } from "./category-settings";
import { priceHistoryPoints } from "./price-history";
import { publicCacheOptions } from "./public-cache";

export const getServerCategorySettings = cache(unstable_cache(
  () => readCategorySettings(getAdminDatabase()),
  ["public-categories-mysql-v2"], publicCacheOptions,
));
export const getServerPriceHistory = cache(unstable_cache(async (slug: string) => {
  if (!slug || slug.includes("/")) return [];
  const db=getAdminDatabase();
  const product=await db.doc(`products/${slug}`).get();
  const merged=Array.isArray(product.data()?.mergedProductIds)?product.data()!.mergedProductIds.filter((id:unknown)=>typeof id==='string').slice(0,29):[];
  const snapshot = await db.collection("priceHistory").where("productSlug", merged.length ? "in" : "==", merged.length ? [slug,...merged] : slug).get();
  return priceHistoryPoints(snapshot.docs.map(doc => doc.data()));
}, ["public-price-history-mysql-v2"], publicCacheOptions));
