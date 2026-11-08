import { ServerRequest, ServerResponse } from "@/lib/http";
import { requestOrigin } from "@/lib/request-origin";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { getSessionAccount } from "@/lib/laravel-identity";
import { AdminError } from "@/lib/admin-model";
import { pageIdentity } from "@/lib/engagement-model";
import { validReaction } from "@/lib/reaction-model";
import { ReactionError,recordReaction } from "@/lib/reaction-store";
const headers={"Cache-Control":"no-store"};
export async function POST(request:ServerRequest) {
  if(request.headers.get("origin")!==requestOrigin(request))return ServerResponse.json({error:"Origem inválida."},{status:403,headers});
  try {
    const account=await getSessionAccount(request);
    if(!account)return ServerResponse.json({error:"Entre com Google para reagir."},{status:401,headers});
    const raw=await request.text();
    if(raw.length>4096) return ServerResponse.json({error:"Pedido inválido."},{status:400,headers});
    let body;
    try {body=JSON.parse(raw);}catch{return ServerResponse.json({error:"Pedido inválido."},{status:400,headers});}
    const identity=pageIdentity(body?.kind,body?.productIds);
    if(!identity||identity.kind!=="product"||!validReaction(body?.reaction))return ServerResponse.json({error:"Reação inválida."},{status:400,headers});
    if(account.firebase?.sign_in_provider!=="google.com"||account.email_verified!==true)return ServerResponse.json({error:"Use uma conta Google verificada para reagir."},{status:403,headers});
    const result=await recordReaction(getAdminDatabase(),account.uid,identity,body.reaction,Date.now());
    return ServerResponse.json(result,{headers});
  }catch(error){
    if(error instanceof AdminError)return ServerResponse.json({error:error.message},{status:error.status,headers});
    if(error instanceof ReactionError)return ServerResponse.json({error:error.message},{status:error.status,headers:{...headers,...(error.retryAfter?{"Retry-After":String(error.retryAfter)}:{})}});
    console.error("Falha ao registrar reação",error instanceof Error?error.message:"erro desconhecido");
    return ServerResponse.json({error:"Não foi possível registrar sua reação. Tente novamente."},{status:503,headers});
  }
}
