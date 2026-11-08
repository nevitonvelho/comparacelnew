import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from "@/lib/admin-api";
import { readAdminUsers, saveUserAccess } from "@/lib/admin-users";
export async function GET(request:ServerRequest) {
  try {await requireAdministrator(request,"users.manage");return ServerResponse.json({users:await readAdminUsers()},{headers:adminHeaders});}
  catch(error){return adminFailure(error);}
}
export async function PATCH(request:ServerRequest) {
  try {const actor=await requireAdministrator(request,"users.manage");await saveUserAccess(actor,await readAdminJson(request));return ServerResponse.json({saved:true},{headers:adminHeaders});}
  catch(error){return adminFailure(error);}
}
