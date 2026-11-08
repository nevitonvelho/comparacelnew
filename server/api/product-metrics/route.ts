import { ServerRequest,ServerResponse } from "@/lib/http";
import { requestOrigin } from "@/lib/request-origin";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { pageIdentity } from "@/lib/engagement-model";
import { getServerProductMetrics } from "@/lib/server-metrics";
const headers={"Cache-Control":"no-store"};
export async function POST(request:ServerRequest) {
  if(request.headers.get("origin")!==requestOrigin(request))return ServerResponse.json({error:"Origem inválida"},{status:403,headers});
  try {
    const raw=await request.text();
    if(raw.length>12000)return ServerResponse.json({error:"Pedido inválido"},{status:400,headers});
    let body;
    try{body=JSON.parse(raw);}catch{return ServerResponse.json({error:"Pedido inválido"},{status:400,headers});}
    if(!Array.isArray(body?.ids)||!body.ids.length||body.ids.length>24||body.ids.some((id:unknown)=>!pageIdentity("product",[id])))return ServerResponse.json({error:"Produtos inválidos"},{status:400,headers});
    const ids=[...new Set(body.ids)] as string[];
    const db=getAdminDatabase();
    // Keep activity validation fresh; metrics cache must not expose inactive products.
    const products=await db.getAll(...ids.map(id=>db.doc(`products/${id}`)), {fieldMask:["isActive"]});
    const active=products.filter(product=>product.data()?.isActive===true);
    const results=await Promise.all(active.map(async product=>[product.id,await getServerProductMetrics(product.id)] as const));
    return ServerResponse.json({products:Object.fromEntries(results)},{headers});
  }catch(error){
    console.error("Falha nas métricas de produto",error instanceof Error?error.message:"erro desconhecido");
    return ServerResponse.json({error:"Métricas indisponíveis"},{status:503,headers});
  }
}
