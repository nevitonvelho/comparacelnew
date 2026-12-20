import "server-only";
import { cache } from "@/lib/server-cache";
import { listBlogPosts, readBlogPost } from "@/lib/blog-store";
import { readServerProduct } from "@/lib/server-product";
import { withBlogCover } from "./blog-covers";
import type { Product } from "./product-model";

export const siteOrigin = (process.env.NEXT_PUBLIC_SITE_URL || "https://comparacel.com.br").replace(/\/$/, "");
export type BlogSummary = { slug: string; title: string; description: string; category: string; coverUrl: string; coverAlt: string; author: string; publishAt: string; updatedAt: string };
export type Article = BlogSummary & { introductionBlocks?: import("./blog-model").BlogContentBlock[]; introduction: string; authorBio: string; sections: { heading: string; body: string; productId?: string; blocks?: import("./blog-model").BlogContentBlock[] }[]; sources: { label: string; url: string }[] };
export type LinkedProduct = Product;

export const getPosts = cache(async (): Promise<BlogSummary[]> => (await listBlogPosts()).map(post => withBlogCover(post, siteOrigin)).map(({ slug, title, description, category, coverUrl, coverAlt, author, publishAt, updatedAt }) => ({ slug, title, description, category, coverUrl, coverAlt, author, publishAt, updatedAt })));
export const getArticle = cache(async (slug: string): Promise<{ post: Article; products: LinkedProduct[] } | null> => {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 140) return null;
  const stored = await readBlogPost(slug);
  if (!stored) return null;
  const post = withBlogCover(stored, siteOrigin);
  const products = (await Promise.all(post.productIds.map(id => readServerProduct(id)))).filter((product): product is NonNullable<typeof product> => Boolean(product));
  return { post, products };
});
export const dateLabel = (value: string) => new Date(value).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
