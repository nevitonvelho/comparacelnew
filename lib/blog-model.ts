import { AdminError, slugify } from "./admin-model";
export type BlogListItem = { content: string; items: BlogListItem[]; meta?: { checked?: boolean } };
export type BlogContentBlock =
  | { type: "paragraph"; data: { text: string } }
  | { type: "header"; data: { text: string; level: 3 | 4 } }
  | { type: "quote"; data: { text: string; caption: string } }
  | { type: "list"; data: { style: "ordered" | "unordered" | "checklist"; items: BlogListItem[] } }
  | { type: "table"; data: { withHeadings: boolean; content: string[][] } };
export type BlogSection = { heading: string; body: string; productId?: string; blocks?: BlogContentBlock[] };

export function validateBlogBlocks(value: unknown): BlogContentBlock[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 100 || JSON.stringify(value).length > 30000) throw new AdminError("Confira os blocos do conteúdo.");
  const content = (value: unknown): string => {
    if (typeof value !== "string" || value.length > 12000) throw new AdminError("Texto do bloco inválido.");
    return value;
  };
  let count = 0;
  function items(value: unknown, depth = 0): BlogListItem[] {
    if (!Array.isArray(value) || depth > 4) throw new AdminError("Lista inválida.");
    return value.map(item => {
      if (++count > 100 || !item || typeof item !== "object") throw new AdminError("Lista muito extensa.");
      return { content: content(item.content), items: items(item.items || [], depth + 1), ...(typeof item.meta?.checked === "boolean" ? { meta: { checked: item.meta.checked } } : {}) };
    });
  }
  return value.map(block => {
    if (!block || typeof block !== "object" || !block.data || typeof block.data !== "object") throw new AdminError("Bloco inválido.");
    const data = block.data;
    if (block.type === "paragraph") return { type: "paragraph", data: { text: content(data.text) } };
    if (block.type === "header" && [3, 4].includes(data.level)) return { type: "header", data: { text: content(data.text), level: data.level } };
    if (block.type === "quote") return { type: "quote", data: { text: content(data.text), caption: content(data.caption || "") } };
    if (block.type === "list" && ["ordered", "unordered", "checklist"].includes(data.style)) return { type: "list", data: { style: data.style, items: items(data.items) } };
    if (block.type === "table") {
      if (!Array.isArray(data.content) || !data.content.length || data.content.length > 60 || data.content.some((row: unknown) => !Array.isArray(row) || row.length > 12)) throw new AdminError("Confira a tabela: até 60 linhas e 12 colunas.");
      return { type: "table", data: { withHeadings: data.withHeadings === true, content: data.content.map((row: unknown[]) => row.map(content)) } };
    }
    throw new AdminError("Tipo de bloco não suportado.");
  });
}
export type BlogPost = {
  slug: string; title: string; description: string; introduction: string; category: string;
  author: string; authorBio: string; introductionBlocks?: BlogContentBlock[]; sections: BlogSection[]; productIds: string[];
  sources: { label: string; url: string }[]; coverUrl: string; coverAlt: string; coverProductId?: string;
  status: "draft" | "published" | "scheduled"; reviewed: boolean; publishAt: string;
  updatedAt: string; createdAt: string; revision: number;
};
export function validateBlogSlug(value: unknown) {
  if (typeof value !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) || value.length > 140 || ["sobre", "sitemap", "robots", "api", "_next"].includes(value)) throw new AdminError("Informe uma URL válida para o artigo.");
  return value;
}
export function validateBlogPost(value: unknown): Omit<BlogPost, "createdAt" | "updatedAt" | "revision"> {
  if (!value || typeof value !== "object") throw new AdminError("Artigo inválido.");
  const v = value as Record<string, unknown>;
  function text(key: string, max: number, required = true) {
    const raw = v[key];
    if (typeof raw !== "string" || raw.length > max || required && !raw.trim()) throw new AdminError(`Confira o campo ${key} (até ${max} caracteres).`);
    return raw.trim();
  }
  if (v.coverProductId !== undefined && (typeof v.coverProductId !== "string" || v.coverProductId && (!Array.isArray(v.productIds) || !v.productIds.includes(v.coverProductId)))) throw new AdminError("Escolha um produto vinculado ao artigo para a capa.");
  const title = text("title", 180);
  const slug = validateBlogSlug(v.slug || slugify(title));
  if (!["draft", "published", "scheduled"].includes(String(v.status))) throw new AdminError("Situação do artigo inválida.");
  const status = v.status as BlogPost["status"];
  if (!Array.isArray(v.sections) || v.sections.length > 20 || v.sections.some(s => !s || typeof s.heading !== "string" || s.heading.length > 180 || typeof s.body !== "string" || s.body.length > 12000 || status !== "draft" && (!s.heading.trim() || !s.body.trim()))) throw new AdminError("Confira as seções do artigo.");
  if (!Array.isArray(v.productIds) || v.productIds.length > 8 || v.productIds.some(id => typeof id !== "string" || !/^[a-z0-9-]+$/.test(id) || id.length > 400)) throw new AdminError("Selecione até oito produtos válidos.");
  for (const section of v.sections) {
    if (section.productId !== undefined && (typeof section.productId !== "string" || section.productId && !(v.productIds as string[]).includes(section.productId))) throw new AdminError("Vincule cada seção a um produto selecionado no artigo.");
  }
  if (!Array.isArray(v.sources) || v.sources.length > 15 || v.sources.some(s => !s || typeof s.label !== "string" || s.label.length > 180 || typeof s.url !== "string" || s.url.length > 2000 || s.url.trim() && !safeBlogUrl(s.url) || status !== "draft" && (!s.label.trim() || !safeBlogUrl(s.url)))) throw new AdminError("Confira os nomes e URLs HTTPS das fontes.");
  const coverUrl = text("coverUrl", 2000, false);
  if (coverUrl && !safeBlogUrl(coverUrl)) throw new AdminError("Use uma URL HTTPS válida para a imagem.");
  const coverAlt = text("coverAlt", 250, false);
  if (coverUrl && !coverAlt) throw new AdminError("Descreva a imagem de capa.");
  const publishAt = text("publishAt", 40, false);
  if (publishAt && !Number.isFinite(Date.parse(publishAt))) throw new AdminError("Data de publicação inválida.");
  if (status === "scheduled" && (!publishAt || Date.parse(publishAt) <= Date.now())) throw new AdminError("Escolha uma data futura para agendar.");
  if (status === "published" && publishAt && Date.parse(publishAt) > Date.now()) throw new AdminError("Use Agendado para publicar no futuro.");
  const description = text("description", 320, status !== "draft");
  const introduction = text("introduction", 6000, status !== "draft");
  const author = text("author", 120, status !== "draft");
  const authorBio = v.authorBio === undefined ? "" : text("authorBio", 800, false);
  if (status !== "draft" && (v.reviewed !== true || v.sections.length < 2 || v.sections.some(s => !s.heading.trim() || !s.body.trim()))) throw new AdminError("Revise o conteúdo e inclua pelo menos duas seções completas antes de publicar ou agendar.");
  return { ...(v.coverProductId !== undefined ? { coverProductId: v.coverProductId as string } : {}), slug, title, description, introduction, ...(v.introductionBlocks !== undefined ? { introductionBlocks: validateBlogBlocks(v.introductionBlocks) } : {}), category: text("category", 100), author, authorBio, sections: v.sections.map(s => ({ heading: s.heading.trim(), body: s.body.trim(), ...(s.blocks !== undefined ? { blocks: validateBlogBlocks(s.blocks) } : {}), ...(s.productId ? { productId: s.productId } : {}) })), productIds: [...new Set(v.productIds as string[])], sources: v.sources.map(s => ({ label: s.label.trim(), url: s.url.trim() })), coverUrl, coverAlt, status, reviewed: v.reviewed === true, publishAt: publishAt ? new Date(publishAt).toISOString() : "" };
}
export function safeBlogUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2000) return false;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
}
export function isPublicBlogPost(post: Pick<BlogPost, "status" | "reviewed" | "publishAt">, now = Date.now()) {
  return post.reviewed === true && ["published", "scheduled"].includes(post.status) && !!post.publishAt && Number.isFinite(Date.parse(post.publishAt)) && Date.parse(post.publishAt) <= now;
}
