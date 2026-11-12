import { ServerRequest, ServerResponse } from "@/lib/http";
import { readSeoReport } from "@/lib/seo-report-store";
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from "@/lib/admin-api";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { readSeoTarget, saveSeoFields, seoHistory } from "@/lib/admin-seo";
import { querySearchConsole } from "@/lib/search-console";
import { absoluteUrl } from "@/lib/seo";
import { invalidateServerCatalog } from "@/lib/server-catalog";
import { validateSeoPath, type SearchRow, type SearchSnapshot, type SeoDetail } from "@/lib/seo-workbench";
export async function GET(request: ServerRequest) {
  try {
    await requireAdministrator(request, "seo.manage");
    const path = validateSeoPath(request.urlInfo.searchParams.get("path")).path;
    const db = getAdminDatabase();
    const snapshot = await readSeoReport(db) as SearchSnapshot | undefined;
    if (request.urlInfo.searchParams.get("compact") === "1") {
      const { page } = await readSeoTarget(db, path, snapshot);
      return ServerResponse.json({ page, queries: [], history: [] } satisfies SeoDetail, { headers: adminHeaders });
    }
    const [{ page }, history] = await Promise.all([readSeoTarget(db, path, snapshot), seoHistory(db, path)]);
    let queries: SearchRow[] = [];
    let queryWarning: string | undefined;
    if (snapshot) {
      try { queries = (await querySearchConsole({ startDate: snapshot.startDate, endDate: snapshot.endDate, dimensions: ["query"], rowLimit: 20, dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "equals", expression: absoluteUrl(path) }] }] })).rows; }
      catch { queryWarning = "Não foi possível carregar as buscas desta página. O diagnóstico do conteúdo continua disponível."; }
    }
    return ServerResponse.json({ page, queries, history, ...(queryWarning ? { queryWarning } : {}) } satisfies SeoDetail, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
export async function PATCH(request: ServerRequest) {
  try {
    const actor = await requireAdministrator(request, "seo.manage");
    const input = await readAdminJson(request);
    const path = validateSeoPath(input?.path).path;
    const result = await saveSeoFields(getAdminDatabase(), actor, path, input?.fingerprint, input?.fields);
    invalidateServerCatalog();
    return ServerResponse.json(result, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
