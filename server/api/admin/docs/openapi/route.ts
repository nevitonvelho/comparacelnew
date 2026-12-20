import { ServerRequest, ServerResponse } from "@/lib/http";
import { docsHeaders, requireDocsOwner } from "@/lib/api-docs/access";
import { siteOpenApi } from "@/lib/api-docs/site-openapi";
import { backendOpenApi } from "@/lib/api-docs/backend-openapi";

export async function GET(request: ServerRequest) {
  const denied = await requireDocsOwner(request);
  if (denied) return denied;
  const spec = request.urlInfo.searchParams.get("spec") === "backend" ? backendOpenApi : siteOpenApi;
  return ServerResponse.json(spec, { headers: docsHeaders });
}
