import { ServerRequest, ServerResponse } from "@/lib/http";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { getSessionAccount } from "@/lib/laravel-identity";
import { executeClientData } from "@/lib/client-data-policy";
import { AdminError } from "@/lib/admin-model";
import { readAdminJson } from "@/lib/admin-api";
import { encodeValues } from "@/lib/laravel-values";

const headers = { "Cache-Control": "no-store, private" };
export async function POST(request: ServerRequest) {
  try {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    const expected = host ? `${request.urlInfo.protocol}//${host}` : request.urlInfo.origin;
    if (origin !== expected) throw new AdminError("Origem inválida.", 403);
    const account = await getSessionAccount(request);
    if (account) {
      if (account.email_verified !== true || account.firebase?.sign_in_provider !== "google.com") throw new AdminError("Use uma conta Google verificada.", 403);
    }
    const result = await executeClientData(getAdminDatabase(), account, await readAdminJson(request));
    return ServerResponse.json(encodeValues(result), { headers });
  } catch (error) {
    return ServerResponse.json({ error: error instanceof AdminError ? error.message : "Dados indisponíveis. Tente novamente." }, { status: error instanceof AdminError ? error.status : 503, headers });
  }
}
