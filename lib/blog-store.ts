import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDatabase } from "./firebase/admin";
import { AdminError } from "./admin-model";
import { isPublicBlogPost, validateBlogPost, validateBlogSlug, type BlogPost } from "./blog-model";
export async function listBlogPosts(publicOnly = true): Promise<BlogPost[]> {
  const query = getAdminDatabase().collection("blogPosts");
  // Draft text never enters public responses. No time cache: withdrawals and schedules take effect immediately.
  const snapshot = await (publicOnly ? query.where("reviewed", "==", true).where("publishAt", "<=", new Date().toISOString()) : query).get();
  return snapshot.docs.map(doc => ({ ...doc.data(), slug: doc.id }) as BlogPost)
    .filter(post => !publicOnly || isPublicBlogPost(post)).sort((a,b) => (b.publishAt || b.updatedAt).localeCompare(a.publishAt || a.updatedAt));
}
export async function readBlogPost(slug: string, publicOnly = true) {
  validateBlogSlug(slug);
  const data = (await getAdminDatabase().doc(`blogPosts/${slug}`).get()).data();
  const post = data ? { ...data, slug } as BlogPost : null;
  return post && (!publicOnly || isPublicBlogPost(post)) ? post : null;
}
export async function saveBlogPost(input: unknown, actor: { uid: string; email?: string }) {
  const post = validateBlogPost(input);
  const revision = (input as { revision?: unknown }).revision;
  if (!Number.isInteger(revision) || Number(revision) < 0) throw new AdminError("Reabra o artigo para salvar.", 409);
  const db = getAdminDatabase();
  return db.runTransaction(async tx => {
    const ref = db.doc(`blogPosts/${post.slug}`);
    const previous = (await tx.get(ref)).data() as BlogPost | undefined;
    if (previous && previous.revision !== revision || !previous && revision !== 0) throw new AdminError("Este artigo foi alterado ou a URL já está em uso. Reabra antes de salvar.", 409);
    const now = new Date().toISOString();
    const result: BlogPost = { ...post, publishAt: post.status === "published" ? post.publishAt || now : post.publishAt, createdAt: previous?.createdAt || now, updatedAt: now, revision: Number(revision) + 1 };
    tx.set(ref, result);
    tx.set(db.collection("adminAudit").doc(), { action: "blog.update", name: post.title, actorUid: actor.uid, actorEmail: actor.email || "", createdAt: Timestamp.fromDate(new Date(now)) });
    return result;
  });
}
