import {ServerRequest,ServerResponse} from '@/lib/http';
import {adminFailure,adminHeaders,readAdminJson,requireAdministrator} from '@/lib/admin-api';
import {AdminError} from '@/lib/admin-model';
import {getAdminDatabase} from '@/lib/firebase/admin';
import {openSearchConfigured,openSearchIndex,openSearchRequest} from '@/lib/opensearch';
import {catalogIdentityCandidates,rebuildCatalogSearch} from '@/lib/catalog-search';
import {analyzeCatalogBatch} from '@/lib/catalog-search-batch';
import {searchProduct} from '@/lib/catalog-search-model';
import {mergeCatalogProducts,previewProductMerge} from '@/lib/catalog-product-merge';
import {withCatalogSearchLease,flushCatalogSearchQueue} from '@/lib/catalog-search-sync';
import {invalidateServerCatalog} from '@/lib/server-catalog';
export async function GET(request:ServerRequest){
 try{
  await requireAdministrator(request,'products.view');
  if(!openSearchConfigured())return ServerResponse.json({configured:false,ready:false},{headers:adminHeaders});
  try{const state=await openSearchRequest<{count:number}>('GET',`/${openSearchIndex()}/_count`);return ServerResponse.json({configured:true,ready:true,indexed:state.count},{headers:adminHeaders});}
  catch{return ServerResponse.json({configured:true,ready:false},{headers:adminHeaders});}
 }catch(error){return adminFailure(error);}
}
export async function POST(request:ServerRequest){
 try{
  const actor=await requireAdministrator(request,'products.view'),input=await readAdminJson(request),db=getAdminDatabase();
  if(!input || typeof input!=='object' || Array.isArray(input))throw new AdminError('Operação inválida.');
  if(input.action==='rebuild' || input.action==='sync'){
   await requireAdministrator(request,'users.manage');
   return ServerResponse.json(input.action==='rebuild'?await withCatalogSearchLease(db,()=>rebuildCatalogSearch(db)):await flushCatalogSearchQueue(db),{headers:adminHeaders});
  }
  if(input.action==='batch')return ServerResponse.json(await analyzeCatalogBatch(db,input.productIds),{headers:adminHeaders});
  if(input.action==='merge'){
   await requireAdministrator(request,'products.edit');await requireAdministrator(request,'products.delete');
   const result=await mergeCatalogProducts(db,actor,input);invalidateServerCatalog();
   return ServerResponse.json(result,{headers:adminHeaders});
  }
  if(input.action!=='candidates' && input.action!=='preview')throw new AdminError('Operação inválida.');
  if(typeof input.productId!=='string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.productId) || input.productId.length>400)throw new AdminError('Escolha um produto.');
  const source=await db.doc(`products/${input.productId}`).get();if(!source.exists || source.data()?.mergedInto)throw new AdminError('Produto não encontrado.',404);
  if(input.action==='preview'){
   if(typeof input.targetId!=='string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.targetId) || input.targetId.length>400)throw new AdminError('Escolha a ficha de destino.');
   const target=await db.doc(`products/${input.targetId}`).get();if(!target.exists)throw new AdminError('Produto não encontrado.',404);
   return ServerResponse.json(previewProductMerge(source.id,source.data()!,target.id,target.data()!),{headers:adminHeaders});
  }
  const candidates=await catalogIdentityCandidates(db,searchProduct(source.id,source.data()!).identity,{excludeId:source.id,activeOnly:false});
  return ServerResponse.json({configured:openSearchConfigured(),available:candidates!==null,candidates:candidates || []},{headers:adminHeaders});
 }catch(error){return adminFailure(error);}
}
