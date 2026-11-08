import {productIdentity,type ProductIdentity} from './product-identity';
export type SearchProduct={id:string;name:string;category:string;brand:string;active:boolean;price:number|null;identity:ProductIdentity;features:string;revision:number};
export function searchProduct(id:string,data:Record<string,unknown>):SearchProduct {
 const identity=productIdentity({name:String(data.name || ''),description:String(data.description || ''),brand:String(data.brandName || ''),category:String(data.categorySlug || ''),specs:Array.isArray(data.specs)?data.specs:[]});
 return {id,name:String(data.name || ''),category:String(data.categorySlug || ''),brand:identity.brand,active:data.isActive===true && !data.mergedInto,price:typeof data.bestPriceCents==='number'?data.bestPriceCents/100:null,identity,features:(Array.isArray(data.specs)?data.specs:[]).map(s=>`${s.name || ''} ${s.display || s.value_text || ''}`).join(' ').slice(0,16000),revision:Number(data.adminRevision)||0};
}
export const catalogSearchMapping={settings:{number_of_shards:1,number_of_replicas:0,analysis:{analyzer:{catalog_text:{type:'custom',tokenizer:'standard',filter:['lowercase','asciifolding']}}}},mappings:{dynamic:'strict',properties:{id:{type:'keyword'},name:{type:'text',analyzer:'catalog_text'},category:{type:'keyword'},brand:{type:'keyword'},active:{type:'boolean'},price:{type:'double'},revision:{type:'long'},features:{type:'text',analyzer:'catalog_text'},identity:{type:'object',dynamic:false,properties:{gtins:{type:'keyword'},mpns:{type:'keyword'},models:{type:'keyword'}}}}}};
export function catalogSearchQuery(input:{text?:string;identity?:ProductIdentity;category?:string;excludeId?:string;activeOnly?:boolean;limit?:number}){
 const should:Record<string,unknown>[]=[];
 if(input.text?.trim())should.push({multi_match:{query:input.text.slice(0,500),fields:['name^5','features'],type:'best_fields',minimum_should_match:'35%'}});
 if(input.identity){
  if(input.identity.gtins.length)should.push({constant_score:{filter:{terms:{'identity.gtins':input.identity.gtins}},boost:100}});
  if(input.identity.mpns.length && input.identity.brand)should.push({constant_score:{filter:{bool:{filter:[{terms:{'identity.mpns':input.identity.mpns}},{term:{brand:input.identity.brand}}]}},boost:50}});
  if(input.identity.models.length)should.push({terms:{'identity.models':input.identity.models,boost:15}});
 }
 return {size:Math.max(1,Math.min(30,input.limit || 12)),_source:['id'],track_total_hits:false,timeout:'1500ms',query:{bool:{filter:[...(input.activeOnly!==false?[{term:{active:true}}]:[]),...(input.category?[{term:{category:input.category}}]:[])],must_not:input.excludeId?[{term:{id:input.excludeId}}]:[],...(should.length?{should,minimum_should_match:1}:{must:[input.category?{match_all:{}}:{match_none:{}}]})}}};
}
