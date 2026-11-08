import {offerVariantName} from './product-family';
import 'server-only';
import {createHash} from 'node:crypto';
import {Timestamp,type Firestore} from 'firebase-admin/firestore';
import {AdminError} from './admin-model';
import {validateProductCapture,type ProductCapture} from './product-capture';
import {verifyExtensionOffer} from './extension-offer-verification';
import {offerBelongsToSource,offerMatchesIdentity,extensionProductIdentity} from './extension-products';
import {curateCatalogProduct} from './catalog-curation';
type Capture=Omit<ProductCapture,'source'>&{source:ProductCapture['source']|'kabum'};
type Actor={uid:string;email?:string};
const digest=(id:string|number)=>createHash('sha256').update(String(id)).digest('hex');
export function validateMaintenanceRun(value:unknown){if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(value))throw new AdminError('Execução de manutenção inválida.');return value;}
function captureInput(value:unknown):Capture{
 const data=value as Record<string,unknown>;
 if(data?.source!=='kabum')return validateProductCapture(value,Date.now(),true);
 const url=new URL(String(data.pageUrl));if(url.protocol!=='https:'||!['www.kabum.com.br','kabum.com.br'].includes(url.hostname)||!/^\/produto\/\d+(?:\/|$)/.test(url.pathname)||url.username||url.password||url.port)throw new AdminError('Página KaBuM inválida.');
 // Reuse all capture constraints; KaBuM has its own canonical product URL.
 const clean=validateProductCapture({...data,source:'amazon',pageUrl:'https://www.amazon.com.br/dp/B000000001'},Date.now(),true);
 return {...clean,source:'kabum',pageUrl:url.href};
}
function productRef(db:Firestore,id:unknown){if(typeof id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||id.length>400)throw new AdminError('Produto inválido.');return db.doc(`products/${id}`);}
export function maintenanceAction(check:{verified:boolean;decision:{conflicts:string[]}},price:number|null,condition:string){
 if(check.decision.conflicts.some(reason=>!/Anúncio já vinculado a outra ficha|Ficha de destino não encontrada/i.test(reason)))return 'removed';
 if(check.decision.conflicts.length)return 'pending';
 if(condition==='used')return 'pending';
 if(!check.verified)return 'pending';
 if(price===null)return 'unavailable';
 if(condition!=='new')return 'pending';
 return 'verified';
}
function bestPrice(offers:Record<string,any>[]){const values=offers.filter(o=>o.is_available!==false&&Number.isFinite(o.priceCents)&&o.priceCents>0).map(o=>o.priceCents);return values.length?Math.min(...values):null;}
export async function maintainExistingOffer(db:Firestore,actor:Actor,input:Record<string,any>){
 const runId=validateMaintenanceRun(input.runId),ref=productRef(db,input.productId);
 if(typeof input.offerId!=='string'||input.offerId.length>200||typeof input.expectedUrl!=='string'||input.expectedUrl.length>4500||!['new','used','unknown'].includes(input.itemCondition))throw new AdminError('Oferta inválida para manutenção.');
 const capture=captureInput(input.capture),before=await ref.get(),old=before.data();
 if(!old||old.mergedInto)throw new AdminError('Produto indisponível.',409);
 const offered=(Array.isArray(old.offers)?old.offers:[]).find((o:Record<string,any>)=>String(o.id)===input.offerId&&o.url===input.expectedUrl);
 if(!offered)throw new AdminError('A oferta foi alterada; recarregue a fila.',409);
 if(capture.source==='kabum'? !/kabum/i.test(String(offered.storeId||'')+' '+String(offered.storeName||'')+' '+input.expectedUrl):!offerBelongsToSource({url:input.expectedUrl} as any,capture.source))throw new AdminError('A coleta não pertence à loja da oferta.');
 const check=await verifyExtensionOffer(db,String(input.productId),capture,true,true);
 let status=maintenanceAction(check,capture.price,input.itemCondition);
 // A redirected advertisement needs a new affiliate; never attach its price to the old link.
 if(status==='verified'&&capture.source!=='kabum'){
  const expected=String(offered.external_id||'');
  const actual=extensionProductIdentity(capture.pageUrl,capture.source);
  if(/^(?:[A-Z0-9]{10}|(?:item-)?MLB\d+|SHP\d+-\d+|MAG[A-Z0-9]+)$/.test(expected)&&expected!==actual)status='pending';
 }
 const at=new Date().toISOString(),audit=db.collection('adminAudit').doc(),stateRef=db.doc(`catalogMaintenance/${input.productId}`),key=digest(input.offerId);
 return db.runTransaction(async tx=>{
  const snapshot=await tx.get(ref),journal=await tx.get(stateRef);const data=snapshot.data();
  if(!data||data.mergedInto||Number(data.adminRevision||0)!==Number(old.adminRevision||0))throw new AdminError('Produto alterado durante a conferência. Repita a leitura.',409);
  const offers=(data.offers||[]) as Record<string,any>[],offer=offers.find(o=>String(o.id)===input.offerId&&o.url===input.expectedUrl);
  if(!offer)throw new AdminError('Oferta alterada durante a conferência.',409);
  const sourceKey=capture.source==='mercadolivre'?`mercadolivre-${offer.external_id}`:`${capture.source}-${offer.external_id}`;
  const mappingRef=db.doc(`adminImportSources/${sourceKey}`),mapping=await tx.get(mappingRef);
  let next=offers;
  if(status==='removed')next=offers.filter(o=>o.id!==offer.id);
  if(status==='verified'||status==='unavailable')next=offers.map(o=>o.id===offer.id?{...o,variantName:offerVariantName(capture.name,capture.specs),priceCents:capture.price===null?o.priceCents:Math.round(capture.price*100),price:capture.price===null?o.price:capture.price,is_available:status==='verified',priceCheckedAt:Timestamp.fromDate(new Date(at)),unavailableSince:status==='verified'?null:o.unavailableSince||Timestamp.fromDate(new Date(at)),maintenanceDecisionId:check.decisionId}:o);
  if(status!=='pending'){
   tx.update(ref,{offers:next,bestPriceCents:bestPrice(next),adminRevision:Number(data.adminRevision||0)+1,updated_at:at,updatedAt:Timestamp.fromDate(new Date(at))});
   if(status==='removed'&&mapping.data()?.productId===input.productId)tx.delete(mappingRef);
   if(status==='verified'&&offer.priceCents!==Math.round(capture.price!*100))tx.create(db.collection('priceHistory').doc(),{productSlug:input.productId,offerId:offer.id,storeId:offer.storeId,priceCents:Math.round(capture.price!*100),price:capture.price,recorded_at:at,source:'maintenance'});
  }
  const entry={runId,status,url:offer.url,storeId:offer.storeId,at,decisionId:check.decisionId,reasons:check.decision,price:capture.price};
  tx.set(stateRef,{productId:input.productId,checks:{...(journal.data()?.checks||{}),[key]:entry},updatedAt:at});
  tx.create(audit,{action:`catalog.maintenance.${status}`,productId:input.productId,offerId:offer.id,runId,decisionId:check.decisionId,actorUid:actor.uid,createdAt:Timestamp.fromDate(new Date(at)),...(status==='removed'?{archivedOffer:offer,reasons:check.decision,capturedTitle:capture.name}:{})});
  return {status,decision:check.decision,decisionId:check.decisionId,price:capture.price};
 });
}
export async function recordMaintenanceAddedOffer(db:Firestore,productId:string,run:unknown,capture:ProductCapture,decisionId:string){
 const runId=validateMaintenanceRun(run),ref=productRef(db,productId),stateRef=db.doc(`catalogMaintenance/${productId}`);
 return db.runTransaction(async tx=>{
  const product=await tx.get(ref),journal=await tx.get(stateRef);const data=product.data();
  const offers=(data?.offers||[]) as Record<string,any>[];
  const identity=extensionProductIdentity(capture.pageUrl,capture.source);
  const offer=offers.find(o=>offerBelongsToSource({url:o.url} as any,capture.source)&&offerMatchesIdentity({url:o.url,externalId:o.external_id} as any,capture.source,identity));
  if(!offer||!offer.is_available||offer.priceCents!==Math.round(capture.price!*100))throw new AdminError('A oferta salva não pôde ser confirmada para reativação.',409);
  tx.set(stateRef,{productId,checks:{...(journal.data()?.checks||{}),[digest(offer.id)]:{runId,status:'verified',url:offer.url,storeId:offer.storeId,at:new Date().toISOString(),decisionId,price:capture.price}},updatedAt:new Date().toISOString()});
 });
}
export async function finalizeMaintenanceProduct(db:Firestore,actor:Actor,input:Record<string,any>){
 const runId=validateMaintenanceRun(input.runId),ref=productRef(db,input.productId),journalRef=db.doc(`catalogMaintenance/${input.productId}`),audit=db.collection('adminAudit').doc();
 return db.runTransaction(async tx=>{
  const snapshot=await tx.get(ref),journal=await tx.get(journalRef);const data=snapshot.data();
  if(!data||data.mergedInto)throw new AdminError('Produto indisponível.',409);
  const offers=(data.offers||[]) as Record<string,any>[],checks=journal.data()?.checks||{};
  const valid=offers.filter(offer=>{const check=checks[digest(offer.id)];return check?.runId===runId&&check.status==='verified'&&check.url===offer.url&&Date.now()-Date.parse(check.at)<86400000&&offer.is_available!==false&&offer.priceCents>0;});
  const eligible=curateCatalogProduct(String(data.name||''),String(data.categorySlug||'')).eligible;
  const reactivated=data.isActive!==true&&eligible&&valid.length>0;
  const at=new Date().toISOString();
  if(reactivated){tx.update(ref,{isActive:true,is_active:true,adminRevision:Number(data.adminRevision||0)+1,updated_at:at,updatedAt:Timestamp.fromDate(new Date(at))});tx.create(audit,{action:'catalog.maintenance.reactivated',productId:input.productId,actorUid:actor.uid,runId,verifiedOfferIds:valid.map(o=>o.id),createdAt:Timestamp.fromDate(new Date(at))});}
  tx.set(journalRef,{...(journal.data()||{}),lastRunId:runId,reactivated,verifiedOffers:valid.map(o=>o.id),updatedAt:at});
  const pendingOffers=offers.filter(offer=>{const check=checks[digest(offer.id)];return check?.runId!==runId||check.url!==offer.url||!['verified','unavailable'].includes(check.status);}).length;
  return {reactivated,isActive:reactivated||data.isActive===true,eligible,verifiedOffers:valid.length,pendingOffers};
 });
}
