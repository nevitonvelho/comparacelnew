import 'server-only';
import type {Firestore} from 'firebase-admin/firestore';
import {AdminError} from './admin-model';
import {catalogIdentityCandidates} from './catalog-search';
import {searchProduct} from './catalog-search-model';
import {curateCatalogProduct} from './catalog-curation';
export async function analyzeCatalogBatch(db:Firestore,input:unknown){
 if(!Array.isArray(input)||input.length<1||input.length>10||input.some(id=>typeof id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||id.length>400))throw new AdminError('Envie de 1 a 10 produtos por lote.');
 const ids=[...new Set(input as string[])];
 const docs=await db.getAll(...ids.map(id=>db.doc(`products/${id}`)),{fieldMask:['name','description','brandName','categorySlug','specs','mergedInto']});
 const results=[];
 // Two lookups at a time bound search/database load on the shared host.
 for(let i=0;i<docs.length;i+=2){
  const rows=await Promise.all(docs.slice(i,i+2).map(async doc=>{
   const data=doc.data();if(!data||data.mergedInto||!curateCatalogProduct(String(data.name||''),String(data.categorySlug||'')).eligible)return null;
   const candidates=await catalogIdentityCandidates(db,searchProduct(doc.id,data).identity,{excludeId:doc.id,activeOnly:false});
   if(candidates===null)throw new AdminError('Busca indisponível. Pause e retome a análise; nenhum produto foi alterado.',503);
   return {id:doc.id,name:String(data.name),candidates:candidates.filter(c=>c.decision.relation==='same'||c.decision.relation==='similar')};
  }));results.push(...rows.filter(row=>row!==null));
 }
 return {processed:ids.length,results};
}
