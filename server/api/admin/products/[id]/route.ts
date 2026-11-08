import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminHeaders, adminFailure, requireAdministrator, readAdminJson } from "@/lib/admin-api";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { saveAdminProduct, deleteAdminProduct } from "@/lib/admin-store";
import { AdminError } from "@/lib/admin-model";
import { invalidateServerCatalog } from "@/lib/server-catalog";
import { revalidatePath } from "@/lib/server-cache";
export async function PATCH(request: ServerRequest, { params }: { params: Promise<{ id: string }> }) {
  try { const account = await requireAdministrator(request, "products.edit"); const value = await readAdminJson(request); if (value?.id !== (await params).id) throw new AdminError("A URL do produto não pode ser alterada."); const product = await saveAdminProduct(getAdminDatabase(), account, value, false); invalidateServerCatalog(); return ServerResponse.json({ product }, { headers: adminHeaders }); }
  catch (error) { return adminFailure(error); }
}

export async function DELETE(request: ServerRequest, { params }: { params: Promise<{id:string}> }) {
  try {
    const account=await requireAdministrator(request,"products.delete");
    const value=await readAdminJson(request);
    const product=await deleteAdminProduct(getAdminDatabase(),account,(await params).id,value?.revision);
    invalidateServerCatalog();
    revalidatePath("/", "layout");
    revalidatePath("/sitemap.xml");
    return ServerResponse.json({product},{headers:adminHeaders});
  } catch(error) {return adminFailure(error);}
}
