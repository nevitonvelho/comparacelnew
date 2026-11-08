import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
async function module(path,deps={}) {
 let source=ts.transpileModule(await readFile(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace('import "server-only";','');
 for(const [name,value] of Object.entries(deps))source=source.replaceAll(JSON.stringify(name),JSON.stringify(value));
 return url(source);
}
const admin=await module('lib/admin-model.ts');
const backend=url('export const backendRequest=(action,body)=>globalThis.awinIdentityBackend(action,body);');
const identityUrl=await module('lib/awin-identity.ts',{'./laravel-api':backend,'./admin-model':admin});
const {checkAwinIdentities,requireAwinIdentity}=await import(identityUrl);
const row={id:'row',name:'Celular Samsung Galaxy S25 128GB Preto',brand:'Samsung',ean:'4006381333931',mpn:'SM-S931B',model:'Galaxy S25'};
const reply=(check,extra={})=>({key:check.key,product_id:check.product_id,revision:7,exact:true,reasons:['Identidade confirmada'],conflicts:[],unknown:[],...extra});
test('read-only identity checks batch requests and preserve real model and MPN separately',async()=>{
 const calls=[];
 globalThis.awinIdentityBackend=async(action,body)=>{calls.push({action,body});return {decisions:body.checks.map(check=>reply(check))};};
 const result=await checkAwinIdentities(Array.from({length:101},(_,i)=>({key:String(i),productId:'phone',row})));
 assert.equal(result.length,101);assert.deepEqual(calls.map(call=>call.body.checks.length),[100,1]);
 assert(calls.every(call=>call.action==='catalog-match-awin'));
 assert.equal(calls[0].body.checks[0].capture.mpn,'SM-S931B');assert.equal(calls[0].body.checks[0].capture.model,'Galaxy S25');
 assert(!JSON.stringify(calls).includes('commit'));
});
test('identity and revision are checked again before association; unavailable or inconsistent responses fail closed',async()=>{
 globalThis.awinIdentityBackend=async(_action,{checks})=>({decisions:checks.map(check=>reply(check))});
 await requireAwinIdentity(row,'phone',7);
 await assert.rejects(requireAwinIdentity(row,'phone',6),error=>error.status===409);
 for(const extra of [{exact:false,unknown:['storage']},{exact:false,conflicts:['Variante divergente: color']}]) {
  globalThis.awinIdentityBackend=async(_action,{checks})=>({decisions:checks.map(check=>reply(check,extra))});
  await assert.rejects(requireAwinIdentity(row,'phone',7),error=>error.status===409);
 }
 for(const response of [{decisions:[]},{decisions:[null]},{decisions:[{key:'wrong'}]}]) {
  globalThis.awinIdentityBackend=async()=>response;
  await assert.rejects(requireAwinIdentity(row,'phone',7),error=>error.status===503);
 }
 globalThis.awinIdentityBackend=async(_action,{checks})=>({decisions:checks.map(check=>reply(check,{conflicts:['storage']}))});
 await assert.rejects(requireAwinIdentity(row,'phone',7),error=>error.status===503);
 globalThis.awinIdentityBackend=async()=>{throw new Error('Backend unavailable');};
 await assert.rejects(requireAwinIdentity(row,'phone',7),/Backend unavailable/);
});
const match=await import(await module('lib/awin-match.ts',{
 './admin-model':admin,'./product-identity':await module('lib/product-identity.ts'),'./awin-identity':identityUrl,
 './extension-products':url('export const extensionProductSimilarity=()=>0;'),
 './admin-store':url('export const adminProductFromData=(id,data)=>({id,...data});'),
}));
function database(products) {
 return {collection:name=>({select:()=>({get:async()=>({size:products.length,docs:(name==='brands'?[{id:'samsung',name:'Samsung'}]:products).map(value=>({id:value.id,data:()=>value}))})})})};
}
const product=(id,specs)=>({id,name:row.name,brandId:'samsung',category:'celulares',specs});
test('identifier retrieval includes all EAN/MPN candidates and only Laravel can authorize an exact match',async()=>{
 const products=[product('gtin',[{slug:'ean',name:'EAN',value:'04006381333931'}]),product('mpn',[{slug:'mpn',name:'MPN',value:row.mpn}])];
 const calls=[];
 globalThis.awinIdentityBackend=async(_action,{checks})=>{calls.push(...checks);return {decisions:checks.map(check=>reply(check,{exact:check.product_id==='gtin',unknown:check.product_id==='mpn'?['color']:[]}))};};
 const result=(await match.suggestAwinProductMatches(database(products),[row])).get(row.id);
 assert.deepEqual(calls.map(check=>check.product_id),['gtin','mpn']);
 assert.equal(result[0].exact,true);assert.equal(result[0].revision,7);assert.equal(result[1].exact,false);
 assert(match.awinDraftDuplicateMessage(result));
});
test('model labels and multiple GTINs retrieve candidates without becoming manufacturer-code proof',async()=>{
 const products=[product('model',[{slug:'modelo',name:'Modelo',value:'Galaxy S25'}]),product('multi',[{slug:'ean',name:'EAN',value:'7894900011517'},{slug:'gtin',name:'GTIN',value:row.ean}])];
 globalThis.awinIdentityBackend=async(_action,{checks})=>({decisions:checks.map(check=>reply(check,{exact:false,unknown:['identity']}))});
 const result=(await match.suggestAwinProductMatches(database(products),[row])).get(row.id);
 assert.equal(result.length,2);assert(result.every(candidate=>!candidate.exact));
 const groups=await match.findAwinCatalogDuplicateGroups(database(products));
 assert(!groups.groups.some(group=>group.reason.includes('MPN')));
});
test('truncated candidate sets and invalid GTINs never become unique exact matches',async()=>{
 let calls=0;globalThis.awinIdentityBackend=async()=>{calls++;throw new Error('unexpected check');};
 const products=Array.from({length:4},(_,i)=>product('phone-'+i,[{slug:'ean',name:'EAN',value:row.ean}]));
 const result=(await match.suggestAwinProductMatches(database(products),[row],false)).get(row.id);
 assert.equal(result.length,3);assert(result.every(candidate=>!candidate.exact));assert.equal(calls,0);
 const invalid={...row,name:'Outro nome',ean:'4006381333932',mpn:'',model:''};
 const noMatch=await match.suggestAwinProductMatches(database([product('invalid',[{slug:'ean',name:'EAN',value:invalid.ean}])]),[invalid],false);
 assert.deepEqual(noMatch.get(row.id),[]);assert.equal(calls,0);
});
const feedStore=await import(await module('lib/awin-feed-store.ts',{
 './admin-model':admin,'./awin-identity':identityUrl,
 './admin-store':url('export const adminProductFromData=(id,data)=>({id,...data});export async function saveAdminProduct(_db,_actor,value,_creating,_now,source){globalThis.awinIdentityWrites.push({value,source});return value;}'),
 './admin-import-store':url('export const ensureImportReference=async()=>{throw new Error("unexpected brand write");};'),
 './awin-store':url('export const readAwinStoreId=async()=>"kabum";'),
 './awin-feed-model':url('export const awinFeedFresh=()=>true;'),
 './firebase/admin':url('export const getAdminBucket=()=>{throw new Error("unexpected image write");};'),
 './laravel-storage':url('export const getDownloadURL=async()=>"";'),
 './admin-import-fetch':url('export const fetchImportResource=async()=>{};'),
 './admin-image':url('export const inspectAdminImage=async()=>{};'),
 './awin-match':url('export const awinDraftDuplicateMessage=()=>null;export const suggestAwinProductMatches=async()=>new Map();'),
 './catalog-curation':url('export const curateCatalogProduct=()=>({eligible:true,category:"celulares"});'),
 './awin-specs':url('export const extractAwinSpecifications=()=>({specs:[],evidence:[]});'),
}));
test('feed import rejects variant conflicts and moved listings before any save, while valid offers preserve identity and history source',async()=>{
 const priorOffer={id:'other',storeId:'amazon',price:200,url:'https://amazon.com.br/dp/B000000001',available:true};
 const original={id:'phone',revision:7,name:row.name,category:'celulares',brandId:'samsung',description:'Descrição original',specs:[],offers:[priorOffer],isActive:true};
 let mapping;
 const db={doc:path=>({get:async()=>({id:path.split('/').at(-1),exists:path==='products/phone',data:()=>path==='products/phone'?structuredClone(original):mapping})}),
  collection:()=>({where:()=>({limit:()=>({get:async()=>({empty:false})})})})};
 const programme={id:17729};const feed={id:'46967',updatedAt:new Date().toISOString()};
 const listing={...row,price:100,inStock:true,productUrl:'https://kabum.com.br/produto/123/phone',affiliateUrl:'https://www.awin1.com/pclick.php?p=123&a=1566116&m=17729'};
 const input={action:'offer',productId:'phone',revision:7,confirmed:true};
 globalThis.awinIdentityWrites=[];
 globalThis.awinIdentityBackend=async(_action,{checks})=>({decisions:checks.map(check=>reply(check,{exact:false,conflicts:['Variante divergente: storage']}))});
 await assert.rejects(feedStore.importAwinFeedProduct(db,{uid:'actor'},programme,feed,listing,input),error=>error.status===409);
 assert.equal(globalThis.awinIdentityWrites.length,0);
 mapping={productId:'different'};
 globalThis.awinIdentityBackend=async()=>{throw new Error('mapping conflict must stop before check');};
 await assert.rejects(feedStore.importAwinFeedProduct(db,{uid:'actor'},programme,feed,listing,input),error=>error.status===409);
 assert.equal(globalThis.awinIdentityWrites.length,0);
 mapping=undefined;
 globalThis.awinIdentityBackend=async(_action,{checks})=>({decisions:checks.map(check=>reply(check))});
 await feedStore.importAwinFeedProduct(db,{uid:'actor'},programme,feed,listing,input);
 assert.equal(globalThis.awinIdentityWrites.length,1);
 const {value,source}=globalThis.awinIdentityWrites[0];
 assert.deepEqual(value.offers[0],priorOffer);assert.equal(value.offers[1].url,listing.affiliateUrl);
 assert.equal(value.id,'phone');assert.equal(value.revision,7);assert.equal(value.description,original.description);
 assert.equal(source.awinFeed.productId,'row');assert.equal(source.awinFeed.destinationUrl,listing.productUrl);
 assert.equal(value.isActive,true);
});
