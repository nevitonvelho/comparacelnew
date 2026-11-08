import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminHeaders, adminFailure, requireAdministrator, readAdminJson } from "@/lib/admin-api";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { readAdminCatalogWithDates } from "@/lib/admin-catalog";
import { saveAdminProduct } from "@/lib/admin-store";
import { invalidateServerCatalog } from "@/lib/server-catalog";
export async function GET(request: ServerRequest) {
  try { const account = await requireAdministrator(request); const catalog = await readAdminCatalogWithDates(getAdminDatabase()); if (!account.access.permissions.includes("products.view")) catalog.products = []; return ServerResponse.json(catalog, { headers: adminHeaders }); }
  catch (error) { return adminFailure(error); }
}
export async function POST(request: ServerRequest) {
  try { const account = await requireAdministrator(request, "products.create"); const product = await saveAdminProduct(getAdminDatabase(), account, await readAdminJson(request), true); invalidateServerCatalog(); return ServerResponse.json({ product }, { status: 201, headers: adminHeaders }); }
  catch (error) { return adminFailure(error); }
}
