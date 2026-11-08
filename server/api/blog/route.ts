import { ServerRequest, ServerResponse } from "@/lib/http";
import { listBlogPosts, readBlogPost } from "@/lib/blog-store";
import { getServerProducts } from "@/lib/server-catalog";
import { AdminError } from "@/lib/admin-model";
export async function GET(request: ServerRequest) {
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  try {
    const slug = request.urlInfo.searchParams.get("slug");
    if (!slug) {
      const posts = await listBlogPosts();
      return ServerResponse.json({ posts: posts.map(({ slug, title, description, category, coverUrl, coverAlt, author, publishAt, updatedAt }) => ({ slug, title, description, category, coverUrl, coverAlt, author, publishAt, updatedAt })) }, { headers });
    }
    const post = await readBlogPost(slug);
    if (!post) return ServerResponse.json({ error: "Artigo não encontrado." }, { status: 404, headers });
    const products = post.productIds.length ? (await getServerProducts()).filter(p => post.productIds.includes(p.id)).map(p => ({ id: p.id, name: p.name, category: p.category, imageUrl: p.imageUrl })) : [];
    return ServerResponse.json({ post, products }, { headers });
  } catch (error) {
    if (error instanceof AdminError) return ServerResponse.json({ error: error.message }, { status: 400, headers });
    console.error("Falha ao consultar blog", error instanceof Error ? error.message : "erro desconhecido");
    return ServerResponse.json({ error: "O blog está temporariamente indisponível." }, { status: 503, headers });
  }
}
