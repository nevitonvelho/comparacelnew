import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminHeaders, adminFailure, requireAdministrator } from "@/lib/admin-api";
export async function GET(request: ServerRequest) {
  try { const account = await requireAdministrator(request); return ServerResponse.json({ uid: account.uid, email: account.email, access: account.access }, { headers: adminHeaders }); }
  catch (error) { return adminFailure(error); }
}
