import { automaticCaptureCategory } from "@/lib/automatic-capture";
import { sameProductFamily } from "@/lib/product-family";
import {curateCatalogProduct} from "@/lib/catalog-curation";
import {maintainExistingOffer,finalizeMaintenanceProduct,recordMaintenanceAddedOffer,validateMaintenanceRun} from "@/lib/catalog-maintenance";
import {verifyExtensionOffer} from "@/lib/extension-offer-verification";
import { amazonAffiliateUrl, currentAmazonPrice } from "@/lib/amazon-current-price";
import { fetchShopeeAffiliateLink, shopeeItem } from "@/lib/shopee-affiliate";
import { randomUUID } from "node:crypto";
import { getDownloadURL } from "@/lib/laravel-storage";
import { ServerRequest, ServerResponse } from "@/lib/http";
import { extensionHeaders, requireExtension } from "@/lib/extension-auth";
import { AdminError } from "@/lib/admin-model";
import { readAdminJson } from "@/lib/admin-api";
import { getAdminBucket, getAdminDatabase } from "@/lib/firebase/admin";
import { validateProductCapture, collectedFromProductCapture } from "@/lib/product-capture";
import { findImportProduct, persistImportedProduct, type ExtensionUpdateMode } from "@/lib/admin-import-store";
import { fetchImportResource } from "@/lib/admin-import-fetch";
import { inspectAdminImage } from "@/lib/admin-image";
import { invalidateServerCatalog, invalidateServerCatalogSoon, getServerProducts } from "@/lib/server-catalog";
import { adminProductFromData } from "@/lib/admin-store";
import { extensionPriceQueue, validateExtensionBatchOffer, extensionProductIdentity, offerBelongsToSource, offerMatchesIdentity, extensionProductSummary, lookupExtensionProduct, lookupExtensionProductWithSuggestions, searchExtensionProducts, detectExtensionCategory, titleCategory, extensionEditUrl, clearExtensionCandidates } from "@/lib/extension-products";
import { revalidatePath } from "@/lib/server-cache";
import { lookupExtensionListing } from "@/lib/extension-products";
import { offerMismatch } from "@/lib/offer-mismatch";
export async function OPTIONS(request:ServerRequest) {
  try{return new ServerResponse(null,{status:204,headers:extensionHeaders(request)});}
  catch{return new ServerResponse(null,{status:403});}
}
export async function GET(request:ServerRequest) {
  let headers={};
  try {
    headers=extensionHeaders(request);await requireExtension(request);
    const db=getAdminDatabase();const params=request.urlInfo.searchParams;
    if(params.has("capabilities"))return ServerResponse.json({capabilities:{batchAffiliateRefresh:true,batchFields:true,batchMinIntervalMs:1000,amazonAffiliateTag:"comparacel06-20"}},{headers});
    // Same official API that updates the prices; the credentials never leave the server.
    if(params.has("shopeeAffiliate")) {
      const pageUrl=params.get("shopeeAffiliate") ?? "";
      if(pageUrl.length>4500)throw new AdminError("Página inválida.");
      const item=shopeeItem(extensionProductIdentity(pageUrl,"shopee"));
      if(!item)throw new AdminError("Anúncio da Shopee inválido.");
      return ServerResponse.json({affiliateUrl:await fetchShopeeAffiliateLink(item)},{headers});
    }
    if(params.has("maintenanceProduct")){
      const id=params.get("maintenanceProduct")||'';
      if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||id.length>400)throw new AdminError('Produto inválido.');
      const doc=await db.doc(`products/${id}`).get(),data=doc.data();
      return ServerResponse.json({product:data&&!data.mergedInto?{...extensionProductSummary(adminProductFromData(doc.id,data)),isActive:data.isActive===true}:null},{headers});
    }
    if(params.has("discovery")||params.has("maintenance")) {
      const collection=db.collection("products");
      const products=await (params.has("maintenance")?collection:collection.where("isActive","==",true)).select("name","categorySlug","offers","mergedInto","brandName","brandId","specs","isActive").get();
      return ServerResponse.json({products:products.docs.filter(doc=>!doc.data().mergedInto).map(doc=>({...extensionProductSummary(adminProductFromData(doc.id,doc.data())),isActive:doc.data().isActive===true,maintenanceEligible:curateCatalogProduct(String(doc.data().name||''),String(doc.data().categorySlug||'')).eligible,brand_name:String(doc.data().brandName||''),specs:adminProductFromData(doc.id,doc.data()).specs.filter(spec=>/marca|fabricante|modelo|model|cor|voltagem|tens[aã]o|mem[oó]ria|armazenamento|polegadas/i.test(spec.name)).slice(0,12).map(spec=>({name:spec.name,value:spec.value}))}))},{headers});
    }
    if(params.has("queue")) {
      const products=await db.collection("products").select("name","offers","mergedInto").get();
      return ServerResponse.json({queue:extensionPriceQueue(products.docs.filter(doc=>!doc.data().mergedInto).map(doc=>adminProductFromData(doc.id,doc.data())))},{headers});
    }
    if(params.has("pageUrl")) {
      const source=params.get("source");const pageUrl=params.get("pageUrl") ?? "";
      if(!["amazon","mercadolivre","shopee","magalu"].includes(source ?? "") || pageUrl.length>4500)throw new AdminError("Página inválida.");
      const identity=extensionProductIdentity(pageUrl,source as "amazon"|"mercadolivre"|"shopee"|"magalu");
      const name=params.get("name") ?? "";
      if(name.length>300)throw new AdminError("Nome muito longo.");
      const {product,suggestions}=await lookupExtensionProductWithSuggestions(db,source as "amazon"|"mercadolivre"|"shopee"|"magalu",identity,name);
      return ServerResponse.json({product:product?extensionProductSummary(product):null,suggestions,automaticSuggestions:true,detectedCategory:detectExtensionCategory(name,product?[product]:suggestions)},{headers});
    }
    if(params.has("q")) {
      const query=params.get("q") ?? "";
      if(query.length>300)throw new AdminError("Busca muito longa.");
      return ServerResponse.json({products:await searchExtensionProducts(db,query)},{headers});
    }
    const result=await db.collection("categories").get();
    return ServerResponse.json({categories:result.docs.map(doc=>({id:String(doc.data().slug ?? doc.id),name:String(doc.data().name ?? doc.id)}))},{headers});
  }
  catch(error){return ServerResponse.json({error:error instanceof AdminError?error.message:"Não foi possível conectar."},{status:error instanceof AdminError?error.status:503,headers});}
}
export async function POST(request:ServerRequest) {
  let headers={};let matchingDecisionId:string|undefined;let release:(()=>Promise<unknown>)|undefined;
  try {
    headers=extensionHeaders(request);
    const actor=await requireExtension(request);
    const input=await readAdminJson(request);
    if(input.mode==='maintenance-offer'||input.mode==='maintenance-finalize'){
      const db=getAdminDatabase();
      const result=input.mode==='maintenance-offer'?await maintainExistingOffer(db,actor,input):await finalizeMaintenanceProduct(db,actor,input);
      clearExtensionCandidates(db);invalidateServerCatalog();revalidatePath(`/produto/${input.productId}`);
      return ServerResponse.json(result,{headers});
    }
    if(input.maintenance===true)validateMaintenanceRun(input.runId);
    if(input.mode === "lookup-listing") {
      if(!["amazon", "mercadolivre", "shopee", "magalu"].includes(input.source) || !Array.isArray(input.entries) || !input.entries.length || input.entries.length > 60)throw new AdminError("Lista inválida.");
      for(const entry of input.entries) {
        if(!entry || typeof entry.pageUrl !== "string" || entry.pageUrl.length > 4500 || typeof entry.name !== "string" || !entry.name.trim() || entry.name.length > 300)throw new AdminError("Produto da lista inválido.");
      }
      return ServerResponse.json({results: await lookupExtensionListing(getAdminDatabase(), input.source, input.entries)}, {headers});
    }
    if(input.mode==='verify-offer') {
      const capture=validateProductCapture(input.capture,Date.now(),input.capture?.source==='amazon');
      return ServerResponse.json(await verifyExtensionOffer(getAdminDatabase(),input.productId,capture,input.maintenance===true,input.maintenance===true),{headers});
    }
    const automaticReuse=input.mode==='reuse-capture';
    if(automaticReuse){
      const checked=validateProductCapture(input.capture,Date.now(),input.capture?.source==='amazon');
      input.category=automaticCaptureCategory(checked,input);
      input.mode='import';input.automatic=false;
      delete input.productId;delete input.batch;delete input.maintenance;
    }
    const mode=(input.mode ?? "import") as ExtensionUpdateMode;
    if(!["import","price","full","offer","unavailable"].includes(mode))throw new AdminError("Operação inválida.");
    const capture=validateProductCapture(input.capture,Date.now(),mode==="unavailable" || input.capture?.source==="amazon");
    const db=getAdminDatabase();
    const identity=extensionProductIdentity(capture.pageUrl,capture.source);
    const matched=await lookupExtensionProduct(db,capture.source,identity);
    let existing=matched;
    if(input.productId !== undefined) {
      if(typeof input.productId!=="string" || input.productId.length>400 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.productId))throw new AdminError("Produto inválido.");
      if(matched && matched.id!==input.productId && !(mode==="unavailable" && input.batch===true))throw new AdminError("Este anúncio já pertence a outro produto.",409);
      const doc=await db.doc(`products/${input.productId}`).get();
      if(!doc.exists)throw new AdminError("Produto não encontrado.",404);
      existing=adminProductFromData(doc.id,doc.data()!);
    }
    if(input.automatic===true){
      if(mode!=='offer')throw new AdminError('Operação automática inválida.');
      const check=await verifyExtensionOffer(db,input.productId,capture,input.maintenance===true,input.maintenance===true);
      matchingDecisionId=check.decisionId;
      if(!check.verified)throw new AdminError('Marca, modelo ou versão não correspondem à ficha cadastrada.',409);
      const linked=existing?.offers.filter(offer=>offerBelongsToSource(offer,capture.source)&&offer.available!==false) || [];
      if(!linked.some(offer=>offerMatchesIdentity(offer,capture.source,identity))&&linked.length>=2&&input.maintenance!==true)throw new AdminError('Esta ficha já tem duas ofertas desta loja. Revise antes de substituir.',409);
    }
    const batchValidation=input.batch===true?validateExtensionBatchOffer(existing,capture.source,identity,input,capture.name):null;
    if(mode!=="import" && !existing)throw new AdminError("Selecione um produto cadastrado.");
    if((mode==="unavailable" || mode==="price") && !existing?.offers.some(offer=>offerBelongsToSource(offer,capture.source) && offerMatchesIdentity(offer,capture.source,identity)) && !batchValidation?.redirectedUnavailable && !batchValidation?.catalogRedirect)throw new AdminError("Este anúncio ainda não está vinculado. Adicione uma oferta com o link de afiliado.");
    const categorySlug=existing?.category ?? input.category;
    if(typeof categorySlug!=="string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(categorySlug))throw new AdminError("Escolha a categoria.");
    const category=await db.collection("categories").where("slug","==",categorySlug).limit(1).get();
    if(category.empty)throw new AdminError("Categoria não cadastrada.");
    // A new product filed under a category its title contradicts needs explicit confirmation.
    const expectedCategory=!existing && mode==="import" ? titleCategory(capture.name) : null;
    if(expectedCategory && expectedCategory!==categorySlug && input.categoryConfirmed!==true && !(await db.collection("categories").where("slug","==",expectedCategory).limit(1).get()).empty)return ServerResponse.json({error:`O título indica a categoria "${expectedCategory}", mas foi escolhida "${categorySlug}". Confira a categoria antes de importar.`,code:"category-mismatch",expectedCategory},{status:409,headers});
    if(input.affiliateUrl!==undefined && (typeof input.affiliateUrl!=="string" || input.affiliateUrl.length>2000))throw new AdminError("Link de afiliado inválido.");
    const savedPriceOffer=mode==="price" ? existing?.offers.find(offer=>offerBelongsToSource(offer,capture.source) && offerMatchesIdentity(offer,capture.source,identity)) : undefined;
    if(capture.source==="amazon" && input.affiliateUrl?.trim() && mode!=="unavailable") {
      let tag;try{tag=new URL(input.affiliateUrl.trim()).searchParams.get("tag");}catch{throw new AdminError("Use o Link completo do SiteStripe com a tag comparacel06-20.");}
      if(tag!=="comparacel06-20")throw new AdminError("A tag Amazon exigida é comparacel06-20. Gere novamente o Link completo no SiteStripe; o link com a tag antiga não foi salvo.");
    }
    const refreshAffiliate = mode === "price" && input.batch === true && input.affiliateUrl !== undefined && ["amazon", "mercadolivre"].includes(capture.source);
    if (refreshAffiliate) {
      const url = new URL(input.affiliateUrl);
      if (capture.source === "amazon" ? !["amazon.com.br", "www.amazon.com.br"].includes(url.hostname) || !url.searchParams.get("tag")?.trim() || extensionProductIdentity(url.href, "amazon") !== identity : url.hostname !== "meli.la" || !/^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) throw new AdminError("Link de afiliado gerado inválido.");
      if (url.protocol !== "https:" || url.username || url.password || url.port) throw new AdminError("Link de afiliado inválido.");
    }
    const affiliateUrl=refreshAffiliate ? input.affiliateUrl.trim() : (mode==="unavailable" || (mode==="price" && (matched || savedPriceOffer)))?capture.pageUrl:(input.affiliateUrl?.trim() || matched?.offers.find(offer=>offerMatchesIdentity(offer,capture.source,identity))?.url || (capture.source==="amazon"?amazonAffiliateUrl(identity):undefined));
    if(!affiliateUrl)throw new AdminError("Informe o link de afiliado desta loja.");
    if(capture.source==="amazon" && mode!=="price" && mode!=="unavailable" && input.affiliateUrl?.trim()) {
      let url: URL;
      try { url=new URL(affiliateUrl); } catch { throw new AdminError("Use o Link completo do SiteStripe da Amazon, com a tag de afiliado."); }
      if(url.protocol!=="https:" || !["amazon.com.br","www.amazon.com.br"].includes(url.hostname) || url.username || url.password || url.port || !url.searchParams.get("tag")?.trim() || extensionProductIdentity(url.href,"amazon")!==identity)throw new AdminError("Use o Link completo do SiteStripe da Amazon para este produto, com a tag de afiliado. Links amzn.to não são aceitos.");
    }
    if(capture.source==="magalu" && mode!=="price" && mode!=="unavailable") {
      let url: URL;try{url=new URL(affiliateUrl);}catch{throw new AdminError("Use o link completo da sua vitrine magazinecomparacel no Magazine Você.");}
      if(url.protocol!=="https:" || !["magazinevoce.com.br","www.magazinevoce.com.br"].includes(url.hostname) || !url.pathname.startsWith("/magazinecomparacel/") || url.username || url.password || url.port || extensionProductIdentity(url.href,"magalu")!==identity)throw new AdminError("Use o link deste produto na vitrine magazinecomparacel, preservando os parâmetros do vendedor.");
    }
    const line=capture.source==="amazon"?affiliateUrl:`${affiliateUrl} ${capture.pageUrl}`;
    const collected=collectedFromProductCapture(capture,line);
    collected.matchDecisionId=matchingDecisionId;
    if(automaticReuse&&!existing){
      const families=(await getServerProducts()).filter(product=>product.category===categorySlug&&sameProductFamily({name:collected.name,brand:collected.brand,category:categorySlug,specs:collected.specs},product));
      if(families.length===1){
        const proof=await verifyExtensionOffer(db,families[0].id,capture);
        if(!proof.verified)throw new AdminError('A família encontrada não teve identidade comprovada. Nenhum produto foi alterado.',409);
        const familyDoc=await db.doc(`products/${families[0].id}`).get();
        existing=adminProductFromData(familyDoc.id,familyDoc.data()!);collected.matchDecisionId=proof.decisionId;
      }
    }
    if(mode==="import"&&!existing)existing=await findImportProduct(db,capture.source,collected,categorySlug);
    // No path, manual or automatic, may link a listing that contradicts the product. Listings already
    // linked keep updating the price, but a different version never rewrites the spec sheet.
    let differentVersion=false;
    if(mode!=="unavailable" && existing) {
      const catalog=await getServerProducts(),product=existing;
      const mismatch=offerMismatch({name:product.name,brand:catalog.find(item=>item.id===product.id)?.brand ?? product.brandId},{name:collected.name,brand:collected.brand},new Set(catalog.map(item=>item.brand)));
      const linked=product.offers.some(offer=>offerBelongsToSource(offer,capture.source) && offerMatchesIdentity(offer,capture.source,identity)) || batchValidation?.catalogRedirect;
      if(mismatch && !linked)throw new AdminError(`Este anúncio não é do produto "${product.name.slice(0,120)}" (${mismatch}). Escolha outro produto ou importe como produto novo.`,409);
      differentVersion=mismatch!==null;
    }
    if(batchValidation?.catalogRedirect) collected.externalId=String(input.expectedIdentity);
    if(batchValidation?.redirectedUnavailable) {
      collected.externalId=String(input.expectedIdentity);
      collected.buyUrl=batchValidation.offer.url;
    }
    const budget=db.doc(`adminImportBudgets/${actor.uid}`);const lease=randomUUID();
    const priceUpdate=mode==="price" || mode==="unavailable" || input.automatic===true;
    // Batch price updates choose what else to refresh; without a choice, older extensions keep refreshing the specs.
    const batchFields=input.batch===true && mode==="price" ? (input.fields && typeof input.fields==="object" ? {specs:input.fields.specs===true,image:input.fields.image===true} : {specs:true,image:false}) : {specs:false,image:false};
    await db.runTransaction(async tx=>{
      const old=(await tx.get(budget)).data() ?? {};const now=Date.now();const same=now-Number(old.windowAt ?? 0)<3600000;
      // Batch price writes are small and sequential (lockUntil still blocks overlaps), so they may run every second.
      const minGap=input.batch===true && (mode==="price" || mode==="unavailable") ? 1000 : 4000;
      if(Number(old.lockUntil)>now || now-Number(old.lastAt ?? 0)<minGap)throw new AdminError("Aguarde a importação em andamento e tente novamente.",429);
      if(!priceUpdate && same && Number(old.count)>=200)throw new AdminError("Limite de 200 importações por hora.",429);
      tx.set(budget,{lease,lockUntil:now+90000,lastAt:now,windowAt:same?old.windowAt:now,count:(same?Number(old.count ?? 0):0)+(priceUpdate?0:1)});
    });
    release=()=>db.runTransaction(async tx=>{if((await tx.get(budget)).data()?.lease===lease)tx.update(budget,{lockUntil:0});});
    // Amazon prices come from the official API; the page price is only a fallback.
    if(capture.source==="amazon" && mode!=="unavailable") {
      const stored=existing?.offers.find(offer=>offerMatchesIdentity(offer,"amazon",identity));
      collected.price=capture.price=await currentAmazonPrice(identity,capture.price,stored?.price?Math.round(stored.price*100):null);
      collected.priceCondition=capture.condition="standard";
    }
    const warnings:string[]=[];let imageUrl="";
    if((mode==="import" || mode==="full") && !collected.specs.length)warnings.push("Ficha técnica não encontrada. Abra as características na loja e colete novamente para completar este produto.");
    if((mode==="import" || mode==="full") && !collected.highlights?.length && !existing?.highlights.length)warnings.push("Nenhum destaque técnico pôde ser confirmado; preencha os pontos positivos e de atenção na edição.");
    if((mode==="full" || batchFields.image || (mode==="import" && !existing?.imageUrl)) && collected.imageUrl)try {
      const image=await fetchImportResource(collected.imageUrl,"image");const info=await inspectAdminImage(image.bytes,image.contentType);
      const file=getAdminBucket().file(`products/import/${randomUUID()}.${info.extension}`);
      await file.save(image.bytes,{resumable:false,preconditionOpts:{ifGenerationMatch:0},metadata:{contentType:image.contentType,cacheControl:"public,max-age=31536000,immutable",metadata:{firebaseStorageDownloadTokens:randomUUID()}}});
      imageUrl=await getDownloadURL(file);
    }catch{warnings.push("Imagem não importada. Envie a imagem na edição do produto.");}
    if(automaticReuse&&!existing?.imageUrl&&!imageUrl)throw new AdminError('A imagem do produto não pôde ser importada. O cadastro automático será tentado novamente.',409);
    // Batch price/availability writes do not change which product owns an offer: keep the
    // shared catalog read and defer the site-wide cache invalidation.
    const lightBatch=input.batch===true && (mode==="price" || mode==="unavailable");
    if(!lightBatch)clearExtensionCandidates(db);
    const result=await persistImportedProduct(db,actor,capture.source,collected,existing,categorySlug,imageUrl,mode,input.batch===true?String(input.storeId):undefined,refreshAffiliate,(input.automatic===true || batchFields.specs) && !differentVersion,mode==="import",typeof input.isActive==="boolean" && input.batch!==true && input.automatic!==true && mode!=="unavailable"?input.isActive:undefined,batchFields.image);
    if(input.maintenance===true&&input.automatic===true&&matchingDecisionId)await recordMaintenanceAddedOffer(db,result.product.id,input.runId,capture,matchingDecisionId);
    if(lightBatch)invalidateServerCatalogSoon();
    else {clearExtensionCandidates(db);invalidateServerCatalog();revalidatePath(`/produto/${result.product.id}`);}
    return ServerResponse.json({product:extensionProductSummary(result.product),created:result.created,name:result.product.name,editPath:extensionEditUrl(result.product.id),warnings,message:result.created?(result.product.isActive?"Produto cadastrado e publicado. Já está disponível na vitrine.":"Produto cadastrado sem publicação. Confira a disponibilidade no painel."):mode==="unavailable"?"Oferta oculta do site e continuará sendo monitorada. Se ficar 60 dias sem preço, o link será removido.":mode==="price"?(refreshAffiliate?"Preço e link de afiliado atualizados.":"Preço atualizado. Link de afiliado e ficha preservados."):mode==="offer"?"Oferta e link de afiliado salvos; as outras ofertas foram mantidas.":mode==="full"?"Informações e oferta atualizadas. Publicação, avaliação e outras lojas preservadas.":"Produto atualizado; publicação e campos manuais preservados."},{headers});
  }catch(error){return ServerResponse.json({error:error instanceof AdminError?error.message:"Não foi possível importar. Tente novamente."},{status:error instanceof AdminError?error.status:503,headers});}
  finally {await release?.().catch(()=>{});}
}
