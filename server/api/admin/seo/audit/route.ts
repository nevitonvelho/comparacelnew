import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from "@/lib/admin-api";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { catalogSeoChecks, readSeoTarget } from "@/lib/admin-seo";
import { auditSeoPage } from "@/lib/seo-audit";
import { validateSeoPath } from "@/lib/seo-workbench";
export async function POST(request: ServerRequest) {
  try {
    await requireAdministrator(request, "seo.manage");
    const input = await readAdminJson(request);
    const path = validateSeoPath(input?.path).path;
    const db = getAdminDatabase();
    const target = await readSeoTarget(db, path);
    const [audit, catalogChecks] = await Promise.all([auditSeoPage(path), catalogSeoChecks(db, path, target.page.fields)]);
    audit.checks.push(...catalogChecks);
    return ServerResponse.json(audit, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
