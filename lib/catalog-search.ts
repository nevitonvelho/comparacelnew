import 'server-only';
import type {Firestore} from 'firebase-admin/firestore';
import {FieldPath} from 'firebase-admin/firestore';
import {openSearchConfigured,openSearchIndex,openSearchRequest} from './opensearch';
import {catalogSearchMapping,catalogSearchQuery,searchProduct} from './catalog-search-model';
import {curateCatalogProduct} from './catalog-curation';
import {compareProductIdentity,type ProductIdentity} from './product-identity';
import {randomUUID} from 'node:crypto';
import {AdminError} from './admin-model';
export type SearchHit={id:string;score:number};
export async function searchCatalogIndex(input:Parameters<typeof catalogSearchQuery>[0]):Promise<SearchHit[]|null>{
 if(!openSearchConfigured())return null;
 try{
  const data=await openSearchRequest<{timed_out?:boolean;_shards?:{failed:number};hits:{hits:{_id:string;_score:number}[]}}>('POST',`/${openSearchIndex()}/_search`,catalogSearchQuery(input));
  if(data.timed_out || data._shards?.failed)return null;
  return data.hits.hits.filter(h=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(h._id) && h._id.length<=400).map(h=>({id:h._id,score:Number(h._score)||0}));
 }catch{return null;}
}
export async function catalogIdentityCandidates(db:Firestore,identity:ProductIdentity,options:{excludeId?:string;activeOnly?:boolean}={}){
 const hits=await searchCatalogIndex({text:identity.name,identity,category:identity.category || undefined,...options,limit:20});
 if(hits===null)return null;
 if(!hits.length)return [];
 const docs=await db.getAll(...hits.map(hit=>db.doc(`products/${hit.id}`)));
 return docs.flatMap(doc=>{
  const data=doc.data();if(!data || data.mergedInto || !curateCatalogProduct(String(data.name || ''),String(data.categorySlug || '')).eligible || options.activeOnly!==false && data.isActive!==true)return [];
  const candidate=searchProduct(doc.id,data);
  return [{id:doc.id,name:candidate.name,revision:candidate.revision,active:candidate.active,decision:compareProductIdentity(identity,candidate.identity),score:hits.find(h=>h.id===doc.id)?.score || 0}];
 });
}
// Rebuild into a separate index; publish atomically only after every batch succeeds.
export async function rebuildCatalogSearch(db:Firestore){
 const alias=openSearchIndex(),index=`${alias}-${Date.now()}-${randomUUID().slice(0,8)}`;
 await openSearchRequest('PUT',`/${index}`,catalogSearchMapping,{timeout:15000});
 let after='',indexed=0,scanned=0;
 try{
  do{
   let query=db.collection('products').select('name','description','brandName','categorySlug','isActive','bestPriceCents','specs','adminRevision','mergedInto').orderBy(FieldPath.documentId()).limit(100);
   if(after)query=query.startAfter(after);
   const batch=await query.get();scanned+=batch.size;
   const products=batch.docs.filter(doc=>{const data=doc.data();return !data.mergedInto && curateCatalogProduct(String(data.name || ''),String(data.categorySlug || '')).eligible;}).map(doc=>searchProduct(doc.id,doc.data()));
   if(products.length){
    const body=products.map(product=>JSON.stringify({index:{_id:product.id}})+'\n'+JSON.stringify(product)+'\n').join('');
    const result=await openSearchRequest<{errors:boolean;items:{index?:{status:number}}[]}>('POST',`/${index}/_bulk`,body,{ndjson:true,timeout:30000});
    if(result.errors || result.items.length!==products.length || result.items.some(item=>!item.index || item.index.status>=300))throw new AdminError('Falha parcial ao indexar; o índice anterior foi preservado.',503);
    indexed+=products.length;
   }
   after=batch.size===100?batch.docs[batch.docs.length-1].id:'';
  }while(after);
  if(!indexed)throw new AdminError('Catálogo vazio; índice anterior preservado.',409);
  await openSearchRequest('POST',`/${index}/_refresh`,undefined,{timeout:15000});
  await openSearchRequest('POST','/_aliases',{actions:[{remove:{index:`${alias}-*`,alias,must_exist:false}},{add:{index,alias}}]},{timeout:15000});
  return {indexed,scanned,index};
 }catch(error){await openSearchRequest('DELETE',`/${index}`,undefined,{timeout:15000}).catch(()=>{});throw error;}
}
