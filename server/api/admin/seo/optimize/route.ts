import { ServerRequest, ServerResponse } from "@/lib/http";
import { readSeoReport } from "@/lib/seo-report-store";
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from "@/lib/admin-api";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { catalogSeoChecks, claimSeoAction, readSeoTarget, saveSeoFields } from "@/lib/admin-seo";
import { generateSeoSuggestion } from "@/lib/openai-seo";
import { auditSeoPage } from "@/lib/seo-audit";
import { AdminError } from "@/lib/admin-model";
import { invalidateServerCatalog } from "@/lib/server-catalog";
import { querySearchConsole } from "@/lib/search-console";
import { absoluteUrl } from "@/lib/seo";
import { seoChecklist, validateSeoPath, type SearchRow, type SearchSnapshot } from "@/lib/seo-workbench";
export async function POST(request: ServerRequest) {
  try {
    const actor = await requireAdministrator(request, "seo.manage");
    const input = await readAdminJson(request);
    const path = validateSeoPath(input?.path).path;
    const db = getAdminDatabase();
    const target = await readSeoTarget(db, path);
    if (input?.fingerprint !== target.page.fingerprint) throw new AdminError("A página mudou. Reabra o diagnóstico antes de corrigir.", 409);
    if (!target.page.active) throw new AdminError("Ative os produtos no catálogo antes de aplicar a otimização automática.");
    await claimSeoAction(db, actor.uid, "generate", Date.now(), path);
    const [audit, catalogChecks] = await Promise.all([auditSeoPage(path), catalogSeoChecks(db, path, target.page.fields)]);
    audit.checks.push(...catalogChecks);
    const snapshot = await readSeoReport(db) as SearchSnapshot | undefined;
    let queries: SearchRow[] = [];
    if (snapshot) { try { queries = (await querySearchConsole({ startDate: snapshot.startDate, endDate: snapshot.endDate, dimensions: ["query"], rowLimit: 20, dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "equals", expression: absoluteUrl(path) }] }] })).rows; } catch { /* Catalog facts remain available. */ } }
    const result = await generateSeoSuggestion({ ...target.context, diagnosis: audit.checks }, target.page.fields, queries);
    const fields = result.fields;
    if (!fields.focusKeyword?.trim() || fields.imageAlts?.length !== target.page.products.length || fields.imageAlts.some(alt => !alt.trim()) || !fields.sections?.length || !fields.internalLinks?.length || !fields.tags.length || fields.description.length < 180 || fields.metaDescription.length < 90 || fields.title.length < 20) throw new AdminError("A IA não completou todos os campos da correção. Nenhuma alteração foi aplicada; tente gerar novamente.", 502);
    await saveSeoFields(db, actor, path, target.page.fingerprint, fields);
    invalidateServerCatalog();
    return ServerResponse.json({ applied: true, fields, model: result.model, beforeAudit: audit, editorialChecks: seoChecklist(fields, target.page.products.length), message: "Correções editoriais aplicadas e versão anterior salva no histórico. Audite novamente para verificar o HTML publicado. Problemas técnicos não foram marcados como corrigidos." }, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
