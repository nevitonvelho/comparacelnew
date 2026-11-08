import "server-only";
import { cache } from "@/lib/server-cache";
import { unstable_cache } from "@/lib/server-cache";
import { publicCacheOptions } from "./public-cache";
import { getAdminDatabase } from "./firebase/admin";
import { productFromData, PUBLIC_PRODUCT_FIELDS } from "./product-data";
function date(value:unknown):string|undefined {
  if(typeof value==='string' && Number.isFinite(Date.parse(value)))return new Date(value).toISOString();
  const stamp=value as {toDate?:()=>Date;seconds?:number;_seconds?:number}|null;
  if(stamp?.toDate)return stamp.toDate().toISOString();
  const seconds=stamp?.seconds ?? stamp?._seconds;
  return typeof seconds==='number' && Number.isFinite(seconds)?new Date(seconds*1000).toISOString():undefined;
}
// Cache individual documents without loading the entire catalog.
export const readServerProduct=cache(unstable_cache(async(id:string)=>{
  if(!id || id.includes('/'))return null;
  const db=getAdminDatabase();
  const [snapshot]=await db.getAll(db.collection('products').doc(id), {fieldMask:PUBLIC_PRODUCT_FIELDS});
  const data=snapshot.data();
  if(!data || data.isActive!==true){
    if(/-p-[a-f0-9]{12}$/.test(id))return (await import('./server-catalog')).getServerProduct(id).then(product=>product ?? null);
    return null;
  }
  const product=productFromData(id,data);
  // A public ficha remains useful when all offers are temporarily unavailable.
  // Drafts and merged source documents above stay private.
  return {...product,updatedAt:date(data.updatedAt ?? data.updated_at),offers:product.offers.map((offer,index)=>({...offer,priceUpdatedAt:date(data.offers?.[index]?.priceCheckedAt)}))};
}, ["public-product-mysql-v4"], publicCacheOptions));

// Follow archived product URLs without exposing drafts or accepting arbitrary paths.
export const readMergedProductDestination=cache(unstable_cache(async(id:string)=>{
 const visited=new Set<string>();let current=id;
 for(let n=0;n<10;n++){
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(current) || current.length>400 || visited.has(current))return null;
  visited.add(current);
  const [doc]=await getAdminDatabase().getAll(getAdminDatabase().doc(`products/${current}`),{fieldMask:['mergedInto']});
  const next=doc.data()?.mergedInto;
  if(typeof next!=='string')return current!==id && await readServerProduct(current)?current:null;
  current=next;
 }
 return null;
}, ["public-merged-product-destination-v1"], publicCacheOptions));
