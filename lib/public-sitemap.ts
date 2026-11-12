import { comparisonIndexable } from "@/lib/comparison-quality";
import { MIN_BRAND_PRODUCTS, productIndexable } from "@/lib/product-indexing";
import { readSearchPaths } from "@/lib/search-visibility";
import { CATEGORY_PAGE_SIZE, categoryPagePath } from "@/lib/category-landing";
import { publicProductSlug } from "@/lib/product-model";
import { institutionalPages } from "@/lib/institutional";
import { listStories } from "@/lib/story-store";
import { listBlogPosts } from "@/lib/blog-store";
import { getServerCategorySettings } from "@/lib/server-public-data";
import { unstable_cache } from "@/lib/server-cache";
import { publicCacheOptions } from "@/lib/public-cache";
type SitemapEntry = { url: string; lastModified?: string | Date; changeFrequency?: string; priority?: number; images?: string[] };
import { getAdminDatabase } from "@/lib/firebase/admin";
import { getServerBrands, getServerProducts } from "@/lib/server-catalog";
import { comparisonSlug } from "@/lib/product-model";
import { absoluteUrl, productModifiedAt } from "@/lib/seo";
export const revalidate = 1800;
const readComparisonIds = unstable_cache(async () => {
  const db = getAdminDatabase();
  const snapshots = await Promise.all([db.collection("comparisons").limit(5000).get(), db.collection("comparisonActivity").limit(5000).get(), db.collection("seoPages").limit(5000).get()]);
  return snapshots.flatMap(snapshot => snapshot.docs.map(doc => {
    const data = doc.data();
    if (typeof data.path === "string" && /^\/comparar\/[a-z0-9-]+$/.test(data.path)) return data.path.slice("/comparar/".length).split("-vs-");
    return Array.isArray(data.productIds) ? data.productIds : [data.productASlug ?? "", data.productBSlug ?? ""];
  }));
}, ["public-sitemap-comparisons-v1"], publicCacheOptions);
export default async function sitemap(): Promise<SitemapEntry[]> {
  const catalog = await getServerProducts();
  // Only pages that compare stores, already attract searches or belong to core categories.
  const visible = await readSearchPaths();
  const products = catalog.filter(product => productIndexable(product, visible));
  const comparisons = await readComparisonIds();
  const entries: SitemapEntry[] = ["/", "/catalogo", "/comparar", "/comunidade", "/mais-acessados"].map(path => ({ url: absoluteUrl(path), changeFrequency: "weekly", priority: path === "/" ? 1 : 0.7 }));
  entries.push(...institutionalPages.map(page => ({ url: absoluteUrl(page.path), changeFrequency: "monthly" as const, priority: 0.4 })));
  entries.push({ url: absoluteUrl("/blog"), changeFrequency: "weekly", priority: 0.8 });
  entries.push({ url: absoluteUrl("/blog/sobre"), changeFrequency: "monthly", priority: 0.4 });
  entries.push({url:absoluteUrl("/stories"),changeFrequency:"weekly",priority:0.7});
  for(const story of await listStories()) entries.push({url:absoluteUrl(`/stories/${story.slug}`),lastModified:story.updatedAt,changeFrequency:"monthly",priority:0.7});
  for (const post of await listBlogPosts()) entries.push({ url: absoluteUrl(`/blog/${post.slug}`), lastModified: post.updatedAt, changeFrequency: "monthly", priority: 0.7 });
  const categoryCounts = new Map<string, number>();
  for (const product of products) categoryCounts.set(product.category, (categoryCounts.get(product.category) ?? 0) + 1);
  for (const category of new Set((await getServerCategorySettings()).categories.map(item => item.id))) {
    const pages = Math.ceil((categoryCounts.get(category) ?? 0) / CATEGORY_PAGE_SIZE);
    for (let page = 1; page <= pages; page++) entries.push({ url: absoluteUrl(categoryPagePath(category, page)), changeFrequency: "weekly", priority: 0.7 });
  }
  // Next interpolates image URLs directly into XML; escape query separators.
  for (const product of products) entries.push({ url: absoluteUrl(`/produto/${publicProductSlug(product.id)}`), ...(productModifiedAt(product) ? { lastModified: productModifiedAt(product) } : {}), ...(product.imageUrl ? { images: [product.imageUrl.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;")] } : {}), changeFrequency: "weekly", priority: 0.8 });
  entries.push({ url: absoluteUrl("/marcas"), changeFrequency: "monthly", priority: 0.5 });
  const brandCounts = new Map<string, number>();
  for (const product of products) brandCounts.set(product.brand, (brandCounts.get(product.brand) ?? 0) + 1);
  for (const brand of (await getServerBrands()).filter(brand => (brandCounts.get(brand.name) ?? 0) >= MIN_BRAND_PRODUCTS)) entries.push({ url: absoluteUrl(`/marca/${brand.slug}`), changeFrequency: "monthly", priority: 0.5 });
  const pairs = new Set<string>();
  const index=new Map(products.map(product=>[product.id,product]));
  for(const product of products)for(const alias of product.aliases ?? [])if(!index.has(alias))index.set(alias,product);
  for (const ids of comparisons) {
    if (ids.length !== 2 || ids[0] === ids[1]) continue;
    const a = index.get(ids[0]);
    const b = index.get(ids[1]);
    if (a && b && comparisonIndexable(a,b)) pairs.add(comparisonSlug([a.id,b.id]));
  }
  for (const slug of [...pairs].slice(0, 5000)) entries.push({ url: absoluteUrl(`/comparar/${slug}`), changeFrequency: "weekly", priority: 0.6 });
  return entries;
}
