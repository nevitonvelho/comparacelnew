import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from "@/lib/admin-api";
import { listBlogPosts, saveBlogPost } from "@/lib/blog-store";
import { revalidatePath } from "@/lib/server-cache";
export async function GET(request: ServerRequest) {
  try { await requireAdministrator(request, "blog.manage"); return ServerResponse.json({ posts: await listBlogPosts(false) }, { headers: adminHeaders }); }
  catch (error) { return adminFailure(error); }
}
export async function POST(request: ServerRequest) {
  try {
    const actor = await requireAdministrator(request, "blog.manage");
    const post = await saveBlogPost(await readAdminJson(request), actor);
    revalidatePath("/sitemap.xml");
    return ServerResponse.json({ post }, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
