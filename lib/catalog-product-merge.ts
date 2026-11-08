import type {Firestore} from 'firebase-admin/firestore';
import {Timestamp} from 'firebase-admin/firestore';
import {createHash,randomUUID} from 'node:crypto';
import {curateCatalogProduct} from './catalog-curation';
import {AdminError} from './admin-model';
import {sameProductFamily,offerVariantName,familyDisplayName} from './product-family';
import {compareProductIdentity} from './product-identity';
import {searchProduct} from './catalog-search-model';
export function previewProductMerge(sourceId:string,source:Record<string,unknown>,targetId:string,target:Record<string,unknown>){
 if(sourceId===targetId || source.mergedInto || target.mergedInto)throw new AdminError('Escolha duas fichas diferentes que ainda não foram unidas.',409);
 if(![source,target].every(data=>curateCatalogProduct(String(data.name || ''),String(data.categorySlug || '')).eligible))throw new AdminError('Uma das fichas está fora do recorte do catálogo.',409);
 const decision=compareProductIdentity(searchProduct(sourceId,source).identity,searchProduct(targetId,target).identity);
 const targetSpecs=Array.isArray(target.specs)?target.specs:[],sourceSpecs=Array.isArray(source.specs)?source.specs:[];
 const key=(s:Record<string,unknown>)=>`${s.group}:${s.keySlug}`;
 const specConflicts=sourceSpecs.filter(spec=>targetSpecs.some(other=>key(spec)===key(other) && String(spec.display)!==String(other.display))).map(spec=>String(spec.name));
 return {sourceId,targetId,sourceName:String(source.name),targetName:String(target.name),sourceRevision:Number(source.adminRevision)||0,targetRevision:Number(target.adminRevision)||0,decision,specConflicts,canMerge:decision.relation==='same',sourceOffers:Array.isArray(source.offers)?source.offers.length:0,targetOffers:Array.isArray(target.offers)?target.offers.length:0};
}
export async function mergeCatalogProducts(db:Firestore,actor:{uid:string;email?:string},input:{sourceId:string;targetId:string;sourceRevision:number;targetRevision:number;confirmed:boolean;family?:boolean}){
 if(!input.confirmed || ![input.sourceId,input.targetId].every(id=>typeof id==='string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && id.length<=400) || ![input.sourceRevision,input.targetRevision].every(Number.isSafeInteger))throw new AdminError('Confira as fichas e confirme a união.');
 const mergeId=randomUUID();
 return db.runTransaction(async tx=>{
  const sourceRef=db.doc(`products/${input.sourceId}`),targetRef=db.doc(`products/${input.targetId}`);
  const [s,t]=await tx.getAll(sourceRef,targetRef);if(!s.exists || !t.exists)throw new AdminError('Produto não encontrado.',404);
  const source=s.data()!,target=t.data()!,preview=previewProductMerge(s.id,source,t.id,target);
  if(preview.sourceRevision!==input.sourceRevision || preview.targetRevision!==input.targetRevision)throw new AdminError('Uma ficha foi alterada; confira a prévia novamente.',409);
  if(!preview.canMerge && !(input.family && sameProductFamily(source,target)))throw new AdminError('A identidade exata não foi comprovada. Produtos similares ficam separados.',409);
  const mappings=await tx.get(db.collection('adminImportSources').where('productId','==',s.id));
  if(mappings.size>400)throw new AdminError('Muitos vínculos para unir em uma operação.',409);
  const mergedProductIds=[...new Set([...(Array.isArray(target.mergedProductIds)?target.mergedProductIds:[]),s.id,...(Array.isArray(source.mergedProductIds)?source.mergedProductIds:[])])];
  if(mergedProductIds.length>29)throw new AdminError('Este grupo precisa de uma revisão específica antes de continuar.',409);
  const offers:Record<string,unknown>[]=(Array.isArray(target.offers)?target.offers:[]).map(offer=>({...offer,...(input.family?{variantName:offer.variantName||offerVariantName(String(target.name),target.specs as {name:string;display:string}[]||[])}:{})})),offerIds=new Map<string,string>();
  for(const offer of (Array.isArray(source.offers)?source.offers:[])){
   const same=offers.find(other=>String(other.storeId)===String(offer.storeId) && (other.url===offer.url || Boolean(offer.external_id && other.external_id===offer.external_id)));
   if(same){offerIds.set(String(offer.id),String(same.id));continue;}
   const id=offers.some(other=>other.id===offer.id)?'offer-merged-'+createHash('sha256').update(s.id+':'+String(offer.id)).digest('hex').slice(0,20):String(offer.id);
   offers.push({...offer,...(input.family?{variantName:offer.variantName||offerVariantName(String(source.name),source.specs as {name:string;display:string}[]||[])}:{}),id});offerIds.set(String(offer.id),id);
  }
  if(offers.length>50)throw new AdminError('A união excederia o limite de 50 ofertas por ficha.',409);
  const prices=offers.filter(o=>o.is_available===true && typeof o.priceCents==='number' && o.priceCents>0).map(o=>Number(o.priceCents));
  const specs=[...(Array.isArray(target.specs)?target.specs:[])];
  for(const spec of (Array.isArray(source.specs)?source.specs:[]))if(!specs.some(other=>other.group===spec.group && other.keySlug===spec.keySlug))specs.push(spec);
  if(specs.length>200)throw new AdminError('A união excederia o limite de especificações da ficha.',409);
  const now=Timestamp.now();
  const patch={...(input.family?{familyGrouped:true,familyName:familyDisplayName(target)}:{}),offers,specs,mergedProductIds,bestPriceCents:prices.length?Math.min(...prices):null,description:target.description || source.description || '',imageUrl:target.imageUrl || source.imageUrl || null,isActive:(target.isActive===true || source.isActive===true) && prices.length>0,is_active:(target.isActive===true || source.isActive===true) && prices.length>0,adminRevision:input.targetRevision+1,updatedAt:now,updated_at:new Date().toISOString()};
  tx.create(db.doc(`productMerges/${mergeId}`),{sourceId:s.id,targetId:t.id,sourceBefore:source,targetBefore:target,actorUid:actor.uid,createdAt:now,decision:input.family?{relation:'family',reason:'Marca e linha coincidem; versões mantidas por oferta'}:preview.decision,specConflicts:preview.specConflicts});
  tx.update(targetRef,patch);
  tx.update(sourceRef,{isActive:false,is_active:false,mergedInto:t.id,mergedAt:now,adminRevision:input.sourceRevision+1});
  for(const mapping of mappings.docs){const old=mapping.data();tx.update(mapping.ref,{productId:t.id,...(old.awinOfferId?{awinOfferId:offerIds.get(old.awinOfferId) || old.awinOfferId}:{}),updatedAt:now});}
  tx.create(db.collection('adminAudit').doc(),{action:'product.merge',productId:t.id,name:String(target.name),sourceProductId:s.id,actorUid:actor.uid,actorEmail:actor.email || '',createdAt:now,mergeId});
  return {id:t.id,sourceId:s.id,mergeId,offers:offers.length};
 });
}
