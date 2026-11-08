import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminFailure, adminHeaders, requireAdministrator } from "@/lib/admin-api";
import { createExtensionKey } from "@/lib/extension-auth";
import { getAdminDatabase } from "@/lib/firebase/admin";
export async function POST(request:ServerRequest) {
  try {const actor=await requireAdministrator(request,"import.manage");return ServerResponse.json(await createExtensionKey(actor.uid),{headers:adminHeaders});}
  catch(error){return adminFailure(error);}
}
export async function DELETE(request:ServerRequest) {
  try {const actor=await requireAdministrator(request,"import.manage");await getAdminDatabase().doc(`adminExtensionKeys/${actor.uid}`).delete();return ServerResponse.json({revoked:true},{headers:adminHeaders});}
  catch(error){return adminFailure(error);}
}
