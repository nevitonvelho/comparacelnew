import { AdminError } from "./admin-model";

export type SeoFields = { title: string; metaDescription: string; description: string; tags: string[]; focusKeyword?: string; imageAlts?: string[]; sections?: { heading: string; body: string }[]; internalLinks?: { path: string; label: string }[] };
export type SeoAuditCheck = { id: string; label: string; status: "pass" | "issue" | "unknown"; evidence: string; correction: string; ai: boolean };
export type SeoAudit = { path: string; url: string; checkedAt: string; checks: SeoAuditCheck[] };
export type SeoKind = "product" | "comparison";
export type SearchMetrics = { clicks: number; impressions: number; ctr: number; position: number };
export type SearchRow = SearchMetrics & { keys: string[] };
export type SearchSnapshot = { fetchedAt: string; startDate: string; endDate: string; previousStartDate: string; previousEndDate: string; rows: SearchRow[]; previousRows: SearchRow[]; truncated: boolean; property: string };
export type SeoProductPreview = { id: string; name: string; imageUrl: string | null };
export type SeoPage = { products: SeoProductPreview[]; path: string; kind: SeoKind; name: string; active: boolean; fields: SeoFields; fingerprint: string; score: number; issues: string[]; current: SearchMetrics | null; previous: SearchMetrics | null; performance: string };
export type SeoHistory = { id: string; at: string; email: string; before: SeoFields; after: SeoFields };
export type SeoDetail = { page: SeoPage; queries: SearchRow[]; queryWarning?: string; history: SeoHistory[] };
export type SeoPageSummary = Omit<SeoPage, "fields" | "fingerprint">;
export type SearchConnectionStatus = { connected: boolean; oauthAvailable: boolean; connectedAt: string | null; connectedBy: string | null; reason: string };
export type SeoReport = { connection: SearchConnectionStatus; pages: SeoPageSummary[]; snapshot: Omit<SearchSnapshot, "rows" | "previousRows"> | null; searchConfigured: boolean; aiConfigured: boolean; truncated: boolean };

export function validateSeoPath(value: unknown): { path: string; kind: SeoKind; ids: string[] } {
  if (typeof value !== "string" || value.length > 900) throw new AdminError("Informe o caminho de um produto ou comparação.");
  const match = /^\/(produto|comparar)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(value);
  if (!match) throw new AdminError("Use /produto/identificador ou /comparar/produto-a-vs-produto-b.");
  const ids = match[1] === "produto" ? [match[2]] : match[2].split("-vs-");
  if (ids.length !== (match[1] === "produto" ? 1 : 2) || new Set(ids).size !== ids.length || ids.some(id => !id || id.length > 400)) throw new AdminError("Caminho inválido.");
  if (ids.length === 2 && ids[0] > ids[1]) throw new AdminError("Use a URL canônica da comparação, com os identificadores em ordem alfabética.");
  return { path: value, kind: match[1] === "produto" ? "product" : "comparison", ids };
}

export function validateSeoFields(value: unknown): SeoFields {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AdminError("Confira os campos de SEO.");
  const data = value as Record<string, unknown>;
  function text(key: string, max: number, min = 1) {
    const value = data[key];
    // Rejecting NUL alongside markup is the purpose of this check.
    // eslint-disable-next-line no-control-regex
    if (typeof value !== "string" || value.trim().length < min || value.trim().length > max || /<[^>]*>|\u0000/.test(value)) throw new AdminError(`${key}: use texto simples entre ${min} e ${max} caracteres.`);
    return value.trim();
  }
  if (!Array.isArray(data.tags) || data.tags.length > 8 || data.tags.some(tag => typeof tag !== "string" || !tag.trim() || tag.length > 60 || /[<>\n\r]/.test(tag))) throw new AdminError("Use até 8 temas de no máximo 60 caracteres.");
  const extras: Partial<SeoFields> = {};
  if (data.focusKeyword !== undefined) extras.focusKeyword = text("focusKeyword", 120, 0);
  if (data.imageAlts !== undefined) {
    // Rejecting NUL alongside markup and newlines is the purpose of this check.
    // eslint-disable-next-line no-control-regex
    if (!Array.isArray(data.imageAlts) || data.imageAlts.length > 2 || data.imageAlts.some(alt => typeof alt !== "string" || alt.length > 250 || /[<>\u0000\n\r]/.test(alt))) throw new AdminError("Use até dois textos alternativos simples de até 250 caracteres.");
    extras.imageAlts = data.imageAlts.map(alt => String(alt).trim());
  }
  for (const key of ["sections", "internalLinks"] as const) {
    const list = data[key];
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.length > (key === "sections" ? 4 : 6)) throw new AdminError(`${key}: limite de itens excedido.`);
    // Rejecting NUL alongside markup is the purpose of this check.
    // eslint-disable-next-line no-control-regex
    const plain = (value: unknown, max: number) => { if (typeof value !== "string" || !value.trim() || value.length > max || /[<>\u0000]/.test(value)) throw new AdminError(`${key}: use texto simples dentro dos limites.`); return value.trim(); };
    if (key === "sections") extras.sections = list.map(item => ({ heading: plain(item?.heading, 120), body: plain(item?.body, 2000) }));
    else extras.internalLinks = list.map(item => { const path = plain(item?.path, 900); if (!/^\/(produto\/[a-z0-9-]+|[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(path)) throw new AdminError("Link interno inválido."); return { path, label: plain(item?.label, 160) }; });
  }
  return { ...extras, title: text("title", 70, 0), metaDescription: text("metaDescription", 160, 0), description: text("description", 12000, 0), tags: [...new Set(data.tags.map(tag => String(tag).trim()))] };
}

export function contentDiagnosis(fields: SeoFields, facts: { hasImage: boolean; specs: number; comparison?: boolean }) {
  const checks: [boolean, number, string][] = [
    [fields.title.trim().length >= 20 && fields.title.trim().length <= 70, 25, "Revise o título SEO: use um título descritivo e específico (20–70 caracteres como referência editorial)."],
    [fields.metaDescription.trim().length >= 90 && fields.metaDescription.trim().length <= 160, 25, "Escreva uma metadescrição específica (90–160 caracteres como referência editorial)."],
    [fields.description.trim().length >= 180, 25, "Amplie o conteúdo útil da descrição com fatos confirmados do cadastro."],
    [facts.hasImage, 10, "Cadastre uma imagem válida para os produtos."],
    [facts.specs >= (facts.comparison ? 10 : 5), 15, "Complete as especificações para dar mais informação à página."],
  ];
  return { score: checks.reduce((total, [pass, points]) => total + (pass ? points : 0), 0), issues: checks.filter(([pass]) => !pass).map(([, , issue]) => issue) };
}

export function performanceLabel(metrics: SearchMetrics | null) {
  if (!metrics) return "Sem dados no período";
  if (metrics.impressions < 30) return "Poucos dados";
  if (metrics.position <= 10 && metrics.ctr >= 0.02) return "Bom desempenho";
  if (metrics.position <= 20) return "Oportunidade de melhoria";
  return "Baixa visibilidade";
}

export function searchPeriods(now = new Date()) {
  // Search Console dates use Pacific Time. Leave three days for finalized data.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const date = new Date(`${today}T12:00:00Z`);
  const at = (offset: number) => { const value = new Date(date); value.setUTCDate(value.getUTCDate() + offset); return value.toISOString().slice(0, 10); };
  return { startDate: at(-30), endDate: at(-3), previousStartDate: at(-58), previousEndDate: at(-31) };
}

export function metricsForPath(rows: SearchRow[], path: string, origin: string): SearchMetrics | null {
  const url = new URL(path, origin).href;
  // Use canonical URLs exactly; do not merge different hosts, query strings or variants.
  const matches = rows.filter(row => row.keys[0] === url);
  const impressions = matches.reduce((sum, row) => sum + row.impressions, 0);
  if (!matches.length) return null;
  const clicks = matches.reduce((sum, row) => sum + row.clicks, 0);
  return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position: impressions ? matches.reduce((sum, row) => sum + row.position * row.impressions, 0) / impressions : 0 };
}

// Editorial guidance inspired by Rank Math and Yoast, independent of ranking.
export function seoChecklist(fields: SeoFields, productCount = 1) {
  const words = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z0-9]+/g) || [];
  const keyword = words(fields.focusKeyword || "");
  const contains = (value: string) => { const tokens = new Set(words(value)); return keyword.length > 0 && keyword.every(word => tokens.has(word)); };
  return [
    { label: "Título descritivo entre 20 e 70 caracteres", pass: fields.title.length >= 20 && fields.title.length <= 70 },
    { label: "Metadescrição específica entre 90 e 160 caracteres", pass: fields.metaDescription.length >= 90 && fields.metaDescription.length <= 160 },
    { label: "Descrição útil com pelo menos 180 caracteres", pass: fields.description.length >= 180 },
    { label: "Seções editoriais com subtítulos", pass: Boolean(fields.sections?.length) },
    { label: "Links internos editoriais definidos", pass: Boolean(fields.internalLinks?.length) },
    { label: "Frase-chave principal definida", pass: keyword.length > 0 },
    { label: "Termos da frase-chave no título", pass: contains(fields.title) },
    { label: "Termos da frase-chave na metadescrição", pass: contains(fields.metaDescription) },
    { label: "Termos da frase-chave na introdução", pass: contains(fields.description.split(/\n\s*\n/)[0]) },
    { label: "Texto alternativo preenchido para cada produto", pass: Array.from({ length: productCount }, (_, i) => fields.imageAlts?.[i]?.trim()).every(Boolean) },
    { label: "Temas relevantes definidos", pass: fields.tags.length > 0 },
  ];
}
