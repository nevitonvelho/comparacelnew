import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from "@/lib/admin-api";
import { AdminError } from "@/lib/admin-model";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { awinConfigured, awinPublisherId, generateAwinLink, readAwinProgrammes, requireAwinProgramme } from "@/lib/awin";
import { connectAwinStore, readAwinStoreId, saveAwinOffer } from "@/lib/awin-store";
import { invalidateServerCatalog } from "@/lib/server-catalog";

export async function GET(request: ServerRequest) {
  try {
    await requireAdministrator(request, "import.manage");
    if (!awinConfigured()) return ServerResponse.json({ configured: false, publisherId: null, programmes: [] }, { headers: adminHeaders });
    const db = getAdminDatabase();
    const programmes = await Promise.all((await readAwinProgrammes()).map(async programme => ({ ...programme, storeId: await readAwinStoreId(db, programme) })));
    return ServerResponse.json({ configured: true, publisherId: awinPublisherId(), programmes }, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
export async function POST(request: ServerRequest) {
  try {
    const actor = await requireAdministrator(request, "import.manage");
    const input = await readAdminJson(request);
    if (!input || !["link", "store", "offer"].includes(input.action)) throw new AdminError("Operação Awin inválida.");
    if (input.action === "store") await requireAdministrator(request, "stores.manage");
    if (input.action === "offer") await requireAdministrator(request, "products.edit");
    const programme = await requireAwinProgramme(input.advertiserId);
    if (input.action === "link") return ServerResponse.json(await generateAwinLink(programme, input.destinationUrl), { headers: adminHeaders });
    const db = getAdminDatabase();
    if (input.action === "store") return ServerResponse.json(await connectAwinStore(db, actor, programme), { headers: adminHeaders });
    const product = await saveAwinOffer(db, actor, programme, awinPublisherId(), input);
    invalidateServerCatalog();
    return ServerResponse.json({ product }, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
