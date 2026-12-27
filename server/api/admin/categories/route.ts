import { ServerRequest, ServerResponse } from "@/lib/http";
import { invalidateServerCatalog } from "@/lib/server-catalog";
import { revalidatePath } from "@/lib/server-cache";
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from "@/lib/admin-api";
import { AdminError, slugify } from "@/lib/admin-model";
import { getAdminDatabase } from "@/lib/firebase/admin";
const reserved = new Set(["admin","api","produto","catalogo","comparar","comunidade","conta","marcas","busca","compare","comparacoes","login","privacidade","termos","minha-conta","marca","perfil"]);
export async function POST(request: ServerRequest) {
  try {
    const actor = await requireAdministrator(request, "categories.manage");
    const input = await readAdminJson(request) as { name?: unknown; slug?: unknown; categories?: unknown; homeLimit?: unknown };
    const db = getAdminDatabase();
    if (typeof input.name === "string") {
      const name = input.name.trim(); const slug = typeof input.slug === "string" ? input.slug : slugify(name);
      if (!name || name.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 140 || reserved.has(slug)) throw new AdminError("Confira o nome e a URL da categoria.");
      await db.runTransaction(async tx => {
        const ref = db.collection("categories").doc(slug);
        const existing = await tx.get(db.collection("categories").where("slug","==",slug).limit(1));
        const direct = await tx.get(ref);
        if (!existing.empty || direct.exists) throw new AdminError("Já existe uma categoria com essa URL.",409);
        tx.create(ref,{name,slug,showOnHome:true,homeOrder:100});
        tx.create(db.collection("adminAudit").doc(),{action:"category-created",name,actorUid:actor.uid,actorEmail:actor.email ?? "",createdAt:new Date()});
      });
    } else {
      if (!Number.isInteger(input.homeLimit) || Number(input.homeLimit)<0 || Number(input.homeLimit)>100 || !Array.isArray(input.categories) || input.categories.length>100) throw new AdminError("Defina uma quantidade entre 0 e 100 categorias.");
      const entries = input.categories as {id:string;showOnHome:boolean;order:number;representativeProductId?:string;seoTitle?:string;seoDescription?:string}[];
      if (entries.some(item=> !item || typeof item.id!=="string" || typeof item.showOnHome!=="boolean" || !Number.isInteger(item.order) || item.order<0 || item.order>999 || (item.representativeProductId!==undefined && (typeof item.representativeProductId!=="string" || item.representativeProductId.length>400 || (item.representativeProductId!=="" && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.representativeProductId))))) || new Set(entries.map(item=>item.id)).size!==entries.length) throw new AdminError("Confira a ordem e a visibilidade das categorias.");
      if (entries.some(item=>[[item.seoTitle,70],[item.seoDescription,160]].some(([value,limit])=>value!==undefined && (typeof value!=="string" || value.trim().length>Number(limit))))) throw new AdminError("O título SEO vai até 70 caracteres e a descrição até 160.");
      await db.runTransaction(async tx=>{
        const snapshot=await tx.get(db.collection("categories"));
        const refs=new Map(snapshot.docs.map(doc=>[String(doc.data().slug ?? doc.id),doc.ref]));
        if(entries.some(item=>!refs.has(item.id))) throw new AdminError("Categoria não encontrada. Atualize o painel.");
        const chosen=entries.filter(item=>item.representativeProductId);
        const products=chosen.length?await tx.getAll(...chosen.map(item=>db.collection("products").doc(item.representativeProductId!))):[];
        for(let index=0;index<chosen.length;index++) {
          const product=products[index];const data=product.data();
          if(!product.exists || data?.categorySlug!==chosen[index].id || data?.isActive!==true || !data?.imageUrl)throw new AdminError("Escolha um produto ativo com imagem da mesma categoria. Atualize o painel se ele foi alterado.");
        }
        for(const item of entries) tx.update(refs.get(item.id)!,{showOnHome:item.showOnHome,homeOrder:item.order,...(item.representativeProductId!==undefined?{representativeProductId:item.representativeProductId}:{}),...(item.seoTitle!==undefined?{seoTitle:item.seoTitle.trim()}:{}),...(item.seoDescription!==undefined?{seoDescription:item.seoDescription.trim()}:{})});
        tx.set(db.doc("siteSettings/categories"),{homeLimit:input.homeLimit});
        tx.create(db.collection("adminAudit").doc(),{action:"categories-home-updated",name:"Categorias da home",actorUid:actor.uid,actorEmail:actor.email ?? "",createdAt:new Date()});
      });
    }
    invalidateServerCatalog();
    revalidatePath("/","layout");
    return ServerResponse.json({saved:true},{headers:adminHeaders});
  } catch(error){return adminFailure(error);}
}
