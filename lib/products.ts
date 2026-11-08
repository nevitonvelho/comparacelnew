import type { Product } from "./product-model";
export type { Product } from "./product-model";
let cached: { products: Product[]; expires: number } | undefined;
let pending: Promise<Product[]> | undefined;
let generation = 0;
export function clearProductsCache() { cached = undefined; pending = undefined; generation++; }
export function loadProducts(): Promise<Product[]> {
  if(cached && cached.expires>Date.now())return Promise.resolve(cached.products);
  if(pending)return pending;
  const started=generation;
  const request=fetch("/api/catalog",{cache:"no-store",signal:AbortSignal.timeout(30000)}).then(async response=>{
    if(!response.ok)throw new Error("Não foi possível carregar o catálogo.");
    const products=await response.json();
    if(!Array.isArray(products))throw new Error("Catálogo inválido.");
    if(started===generation)cached={products,expires:Date.now()+60000};
    return products as Product[];
  }).finally(()=>{if(pending===request)pending=undefined;});
  pending=request;
  return request;
}
