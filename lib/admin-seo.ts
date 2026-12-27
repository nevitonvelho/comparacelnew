import "server-only";
import { createHash } from "node:crypto";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { AdminError } from "./admin-model";
import { productFromData } from "./product-data";
import { absoluteUrl, siteUrl } from "./seo";
import { seoDocumentId } from "./seo-content";
import { contentDiagnosis, metricsForPath, performanceLabel, validateSeoFields, validateSeoPath, type SearchSnapshot, type SeoFields, type SeoPage, type SeoHistory } from "./seo-workbench";

function fieldsFromProduct(data: Record<string, unknown>): SeoFields {
  return { title: String(data.meta_title || ""), metaDescription: String(data.meta_description || ""), description: String(data.description || ""), focusKeyword: String(data.seo_focus_keyword || ""), imageAlts: [String(data.image_alt || "")], sections: Array.isArray(data.seo_sections) ? data.seo_sections : [], internalLinks: Array.isArray(data.seo_links) ? data.seo_links : [], tags: Array.isArray(data.seo_tags) ? data.seo_tags.filter((tag): tag is string => typeof tag === "string").slice(0, 8) : [] };
}
function sourceFingerprint(path: string, records: Record<string, unknown>[], seoRevision: number) {
  return createHash("sha256").update(JSON.stringify({ path, products: records.map(value => ({ name: value.name, revision: value.adminRevision || 0, fields: fieldsFromProduct(value), specs: value.specs, imageUrl: value.imageUrl, categorySlug: value.categorySlug, isActive: value.isActive })), saved: seoRevision })).digest("hex");
}
export async function readSeoTarget(db: Firestore, path: string, snapshot?: SearchSnapshot | null, preload?: { products: Map<string, Record<string, unknown>>; seo: Map<string, Record<string, unknown>> }) {
  const target = validateSeoPath(path);
  const data = preload ? target.ids.map(id => preload.products.get(id)) : (await db.getAll(...target.ids.map(id => db.collection("products").doc(id)))).map(doc => doc.data());
  if (data.some(value => !value)) throw new AdminError("Produto não encontrado.", 404);
  const records = data as Record<string, unknown>[];
  const products = records.map((value, index) => productFromData(target.ids[index], value));
  if (products.length === 2 && products[0].category !== products[1].category) throw new AdminError("Compare produtos da mesma categoria.");
  const saved = target.kind === "comparison" ? preload ? preload.seo.get(path) : (await db.collection("seoPages").doc(seoDocumentId(path)).get()).data() : undefined;
  const fields: SeoFields = target.kind === "product" ? fieldsFromProduct(records[0]) : saved?.fields || { title: "", metaDescription: "", description: "", tags: [] };
  const fingerprint = sourceFingerprint(path, records, Number(saved?.revision) || 0);
  const current = snapshot ? metricsForPath(snapshot.rows, path, siteUrl) : null;
  const previous = snapshot ? metricsForPath(snapshot.previousRows, path, siteUrl) : null;
  const page: SeoPage = { products: products.map(product => ({ id: product.id, name: product.name, imageUrl: product.imageUrl })), path, kind: target.kind, name: products.map(product => product.name).join(" vs "), active: records.every(value => value.isActive === true), fields, fingerprint, ...contentDiagnosis(fields, { hasImage: products.every(product => Boolean(product.imageUrl)), specs: products.reduce((sum, product) => sum + product.specs.filter(spec => spec.display !== "—").length, 0), comparison: target.kind === "comparison" }), current, previous, performance: performanceLabel(current) };
  const allowedLinks = [{ path: "/catalogo", label: "Explorar o catálogo de produtos" }, ...products.filter(product => `/produto/${product.id}` !== path).map(product => ({ path: `/produto/${product.id}`, label: product.name.slice(0, 160) }))];
  return { page, context: { allowedLinks, kind: target.kind, products: products.map(product => ({ id: product.id, name: product.name, brand: product.brand, category: product.category, specs: product.specs.slice(0, 120).map(spec => ({ name: spec.name, group: spec.group, value: spec.display.slice(0, 300) })), description: product.description?.slice(0, 8000) })) }, versions: records.map(value => Number(value.adminRevision) || 0), seoRevision: Number(saved?.revision) || 0 };
}

export async function seoHistory(db: Firestore, path: string): Promise<SeoHistory[]> {
  const history = await db.collection("adminSeoHistory").where("path", "==", path).orderBy("at", "desc").limit(8).get();
  return history.docs.map(doc => { const value = doc.data(); return { id: doc.id, at: value.at, email: value.email || "", before: value.before, after: value.after }; });
}

export async function saveSeoFields(db: Firestore, actor: { uid: string; email?: string }, path: string, fingerprint: unknown, value: unknown) {
  const target = await readSeoTarget(db, path);
  if (typeof fingerprint !== "string" || fingerprint !== target.page.fingerprint) throw new AdminError("O conteúdo mudou. Reabra o diagnóstico antes de aplicar.", 409);
  const fields = validateSeoFields(value);
  const parsed = validateSeoPath(path);
  const allowedLinks = new Set(target.context.allowedLinks.map(link => link.path));
  if (fields.internalLinks?.some(link => !allowedLinks.has(link.path))) throw new AdminError("Use somente os links internos disponíveis para esta página.");
  if (fields.imageAlts && fields.imageAlts.length !== parsed.ids.length) throw new AdminError("Informe um texto alternativo por produto, na ordem apresentada.");
  const refs = parsed.ids.map(id => db.collection("products").doc(id));
  const seoRef = db.collection("seoPages").doc(seoDocumentId(path));
  const historyRef = db.collection("adminSeoHistory").doc();
  const auditRef = db.collection("adminAudit").doc();
  const at = new Date().toISOString();
  await db.runTransaction(async tx => {
    const latest = await tx.getAll(...refs);
    const seo = parsed.kind === "comparison" ? await tx.get(seoRef) : null;
    if (latest.some(doc => !doc.exists) || sourceFingerprint(path, latest.map(doc => doc.data() || {}), Number(seo?.data()?.revision) || 0) !== fingerprint) throw new AdminError("A página foi alterada em outra aba. Recarregue o diagnóstico.", 409);
    const stamp = Timestamp.now();
    if (parsed.kind === "product") tx.set(refs[0], { meta_title: fields.title, ...(fields.title !== target.page.fields.title ? { meta_title_active: fields.title !== "" } : {}), meta_description: fields.metaDescription, description: fields.description, seo_tags: fields.tags, seo_focus_keyword: fields.focusKeyword || "", image_alt: fields.imageAlts?.[0] || "", seo_sections: fields.sections || [], seo_links: fields.internalLinks || [], adminRevision: target.versions[0] + 1, updatedAt: stamp, updated_at: at }, { merge: true });
    else tx.set(seoRef, { path, fields, revision: target.seoRevision + 1, updatedAt: stamp, updatedBy: actor.uid }, { merge: true });
    tx.set(historyRef, { path, at, email: actor.email || "", uid: actor.uid, before: target.page.fields, after: fields });
    tx.set(auditRef, { action: "seo.update", at: stamp, email: actor.email || "", uid: actor.uid, name: target.page.name, productId: parsed.ids[0] });
  });
  return { path, url: absoluteUrl(path) };
}

export async function claimSeoAction(db: Firestore, uid: string, kind: "generate" | "sync", now = Date.now(), path?: string) {
  const ref = db.collection("adminSeoLimits").doc(kind === "sync" ? "search-sync" : seoDocumentId(uid));
  await db.runTransaction(async tx => {
    const data = (await tx.get(ref)).data() || {};
    const pageRef = kind === "generate" && path ? db.collection("adminSeoLimits").doc(seoDocumentId(`${uid}:${validateSeoPath(path).path}`)) : null;
    const pageData = pageRef ? (await tx.get(pageRef)).data() || {} : data;
    const day = new Date(now).toISOString().slice(0, 10);
    const count = data.day === day ? Number(data.count) || 0 : 0;
    const cooldown = kind === "sync" ? 300000 : 30000;
    if (Number(pageData.lastAt) > now - cooldown) {
      const retryAfterMs = Number(pageData.lastAt) + cooldown - now;
      const error = new AdminError(kind === "sync" ? "Aguarde 5 minutos entre sincronizações." : `Uma geração desta página foi iniciada recentemente. Aguarde ${Math.ceil(retryAfterMs / 1000)} segundos para gerar novamente. Salvar conteúdo pronto não exige espera.`, 429);
      error.retryAfterMs = retryAfterMs;
      throw error;
    }
    tx.set(ref, { day, count: count + 1, lastAt: now });
    if (pageRef) tx.set(pageRef, { lastAt: now });
  });
}

export async function catalogSeoChecks(db: Firestore, path: string, fields: SeoFields) {
  const [products, comparisons] = await Promise.all([
    db.collection("products").select("meta_title", "meta_description").limit(501).get(),
    db.collection("seoPages").select("path", "fields").limit(501).get(),
  ]);
  const entries = [...products.docs.slice(0, 500).map(doc => ({ path: `/produto/${doc.id}`, title: doc.data().meta_title, metaDescription: doc.data().meta_description })), ...comparisons.docs.slice(0, 500).map(doc => ({ path: doc.data().path, title: doc.data().fields?.title, metaDescription: doc.data().fields?.metaDescription }))];
  const truncated = products.size > 500 || comparisons.size > 500;
  const normalize = (text: unknown) => typeof text === "string" ? text.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase("pt-BR") : "";
  return (["title", "metaDescription"] as const).map(key => {
    const value = normalize(fields[key]);
    const matches = entries.filter(entry => entry.path !== path && value && normalize(entry[key]) === value);
    return { id: `duplicate-${key}`, label: key === "title" ? "Título exclusivo no catálogo" : "Metadescrição exclusiva no catálogo", status: !value ? "unknown" as const : matches.length ? "issue" as const : truncated ? "unknown" as const : "pass" as const, evidence: !value ? "Campo editorial ainda vazio." : matches.length ? `Texto também encontrado em ${matches.slice(0, 5).map(entry => entry.path).join(", ")}${truncated ? " (amostra limitada)" : ""}` : `${entries.length} registros conferidos; nenhuma duplicidade exata${truncated ? ". Consulta limitada a 500 produtos e 500 comparações." : "."}`, correction: "Gerar texto específico para os produtos e a intenção desta página.", ai: true };
  });
}
