import 'server-only';
import type {Firestore} from 'firebase-admin/firestore';
import {randomUUID} from 'node:crypto';
import {openSearchConfigured,openSearchIndex,openSearchRequest} from './opensearch';
import {searchProduct} from './catalog-search-model';
import {curateCatalogProduct} from './catalog-curation';
import {AdminError} from './admin-model';
export async function withCatalogSearchLease<T>(db:Firestore,operation:()=>Promise<T>){
 const ref=db.doc('systemLocks/catalogSearch'),token=randomUUID();
 await db.runTransaction(async tx=>{const old=await tx.get(ref);if(Number(old.data()?.expires)>Date.now())throw new AdminError('Uma sincronização de busca já está em andamento.',409);tx.set(ref,{token,expires:Date.now()+600000});});
 try{return await operation();}finally{await db.runTransaction(async tx=>{const old=await tx.get(ref);if(old.data()?.token===token)tx.delete(ref);});}
}
export async function flushCatalogSearchQueue(db:Firestore){
 if(!openSearchConfigured())return {configured:false,updated:0};
 return withCatalogSearchLease(db,async()=>{
  const jobs=await db.collection('catalogSearchQueue').limit(50).get();
  if(jobs.empty)return {configured:true,updated:0};
  const docs=await db.getAll(...jobs.docs.map(job=>db.doc(`products/${job.id}`)));
  const body=docs.map(doc=>{
   const data=doc.data();
   if(!data || data.mergedInto || !curateCatalogProduct(String(data.name || ''),String(data.categorySlug || '')).eligible)return JSON.stringify({delete:{_id:doc.id}})+'\n';
   return JSON.stringify({index:{_id:doc.id}})+'\n'+JSON.stringify(searchProduct(doc.id,data))+'\n';
  }).join('');
  const result=await openSearchRequest<{errors:boolean;items:Record<string,{status:number}>[]}>('POST',`/${openSearchIndex()}/_bulk?require_alias=true&refresh=wait_for`,body,{ndjson:true,timeout:30000});
  if(result.items.length!==jobs.size)throw new AdminError('Sincronização de busca incompleta; fila preservada.',503);
  let updated=0;
  for(let i=0;i<jobs.size;i++){
   const status=result.items[i].index?.status ?? result.items[i].delete?.status;
   if(!status || status>=300 && !(status===404 && result.items[i].delete))continue;
   const job=jobs.docs[i];
   await db.runTransaction(async tx=>{const latest=await tx.get(job.ref);if(latest.data()?.token===job.data().token)tx.delete(job.ref);});updated++;
  }
  return {configured:true,updated,failed:jobs.size-updated};
 });
}
