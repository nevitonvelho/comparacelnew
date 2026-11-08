import 'server-only';
import {cache} from '@/lib/server-cache';
import {unstable_cache} from '@/lib/server-cache';
import {publicCacheOptions} from './public-cache';
import {searchCatalogIndex} from './catalog-search';
import {readServerProduct} from './server-product';
import {getServerProducts} from './server-catalog';
import type {Product} from './product-model';
import {compareProductIdentity,productIdentity} from './product-identity';
function kind(product:Product){
 const name=product.name.toLowerCase();
 return name.match(/^(air cooler|water cooler|processador|placa de video|placa[ -]mae|memoria|fonte|gabinete|ssd|hd|teclado|mouse|controle|console|impressora|scanner|soundbar|caixa de som|microfone|projetor|roteador|switch|repetidor|modem)\b/)?.[1] || product.category;
}
function identity(product:Product){return productIdentity({name:product.name,brand:product.brand,category:product.category,specs:product.specs.map(spec=>({...spec,value:spec.display}))});}
export const comparisonCandidates=cache(unstable_cache(async(product:Product):Promise<Product[]>=>{
 const hits=await searchCatalogIndex({text:product.name,category:product.category,excludeId:product.id,limit:20});
 const retrieved=hits?.length?await Promise.all(hits.map(hit=>readServerProduct(hit.id))):await getServerProducts();
 const ownIdentity=identity(product);
 return retrieved.filter((item):item is Product=>Boolean(item && !item.identityReviewRequired && item.id!==product.id && item.category===product.category && kind(item)===kind(product)))
  .filter(item=>compareProductIdentity(ownIdentity,identity(item)).relation!=='same')
  .map(item=>{
   const own=new Set(product.specs.map(spec=>spec.slug)),shared=item.specs.filter(spec=>own.has(spec.slug)).length;
   const price=product.price && item.price?Math.min(product.price,item.price)/Math.max(product.price,item.price):0;
   const feature=shared/Math.max(own.size,item.specs.length,1);
   return {item,score:price*0.6+feature*0.3+(item.brand===product.brand?0.1:0)};
  }).sort((a,b)=>b.score-a.score || a.item.id.localeCompare(b.item.id)).slice(0,4).map(row=>row.item);
}, ['public-comparison-candidates-v1'], publicCacheOptions));
