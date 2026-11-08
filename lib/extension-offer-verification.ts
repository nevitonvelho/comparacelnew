import 'server-only';
import type {Firestore} from 'firebase-admin/firestore';
import {AdminError} from './admin-model';
import type {ProductCapture} from './product-capture';
import {parseImportLine} from './admin-import-model';
import {matchCatalogListing} from './catalog-matching';
import {compareProductImages} from './product-image-comparison';
import {curateCatalogProduct} from './catalog-curation';
export async function verifyExtensionOffer(db:Firestore,productId:unknown,capture:Omit<ProductCapture,'source'>&{source:ProductCapture['source']|'kabum'},maintenance=false,auditExisting=false){
 if(typeof productId!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(productId)||productId.length>400)throw new AdminError('Produto inválido.');
 const doc=await db.doc(`products/${productId}`).get(),data=doc.data();
 if(!data||(!maintenance&&data.isActive!==true)||data.mergedInto||(!maintenance&&!curateCatalogProduct(String(data.name||''),String(data.categorySlug||'')).eligible))throw new AdminError('Produto fora do catálogo publicado.',409);
 const listing=capture.source==='kabum'?{kind:'item',externalId:new URL(capture.pageUrl).pathname.match(/\/produto\/(\d+)/)?.[1]||''}:parseImportLine(capture.pageUrl,capture.source);
 const externalId=listing.kind==='item'&&capture.source==='mercadolivre'?`item-${listing.externalId}`:listing.externalId;
 if(!externalId)throw new AdminError('Anúncio sem identificador válido.');
 const purpose=auditExisting?'audit':'offer';
 const collected={externalId,name:capture.name,brand:capture.brand,specs:capture.specs.map((spec,index)=>({...spec,slug:'',group:'',type:'text' as const,unit:'',higherIsBetter:null,order:index}))};
 let result=await matchCatalogListing(capture.source,collected,String(data.categorySlug||''),productId,purpose);
 let visual=null;
 if(result.status==='pending'&&result.conflicts.length===0&&process.env.CATALOG_MATCH_VISUAL_ENABLED!=='false'){
  visual=await compareProductImages(data.imageUrl,capture.imageUrl);
  if(visual?.informative)result=await matchCatalogListing(capture.source,collected,String(data.categorySlug||''),productId,purpose,visual);
 }
 const verified=result.status==='matched'&&result.product_id===productId;
 return {verified,visual,searchAvailable:result.search.available,score:result.score,scoreType:result.score_type,decisionId:result.decision_id,status:result.status,decision:{relation:verified?'same':result.conflicts.length?'different':result.status==='pending'?'similar':'insufficient',reasons:result.reasons,conflicts:result.conflicts,missing:result.unknown.map(field=>`Atributo desconhecido: ${field}`)}};
}
