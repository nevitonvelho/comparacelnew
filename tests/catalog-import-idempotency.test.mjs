import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const adminUrl=url(compile(await readFile('lib/admin-model.ts','utf8')));
const matchingUrl=url(`export async function matchCatalogListing(){return globalThis.catalogImportFixture.decision;}export function pendingMatchError(){return new Error('pending review');}`);
const persistenceUrl=url(`import {AdminError} from ${JSON.stringify(adminUrl)};
 export const adminProductFromData=(id,data)=>({...data,id});export function createAdminReference(){}
 export async function saveAdminProduct(_db,_actor,input,creating,_at,source){const f=globalThis.catalogImportFixture;f.calls++;if(f.failOnce){f.failOnce=false;throw new AdminError('revision conflict',409);}assertCreating(creating,f);f.product={...structuredClone(input),revision:input.revision+1};f.mapping={productId:input.id};return f.product;}
 function assertCreating(creating,f){if(creating&&f.product)throw new Error('duplicate create');}`);
const source=compile(await readFile('lib/admin-import-store.ts','utf8')).replace('"./admin-model"',JSON.stringify(adminUrl)).replace('"./admin-store"',JSON.stringify(persistenceUrl)).replace('"./catalog-matching"',JSON.stringify(matchingUrl)).replace(/from [\"']\.\/product-family[\"']/g,'from '+JSON.stringify(url(compile(await readFile('lib/product-family.ts','utf8')))));
const {persistImportedProduct,findImportProduct}=await import(url(source));
const product=()=>({id:'catalog-stable',revision:1,name:'Existing Passione',brandId:'tres',category:'cafeteiras',description:'Editorial description',imageUrl:'',isActive:true,overallScore:0,metaTitle:'',metaDescription:'',specs:[],highlights:[],offers:[{id:'amazon-ad',storeId:'amazon',externalId:'B012345678',price:300,url:'https://www.amazon.com.br/dp/B012345678?tag=owner',available:true}]});
const collected=()=>({catalogProductId:'catalog-stable',name:'Passione',brand:'TRES',description:'scraped',imageUrl:'',price:280,specs:[],externalId:'item-MLB123456789',buyUrl:'https://meli.la/affiliate'});
const db=()=>({collection:()=>({where:()=>({limit:()=>({get:async()=>({empty:false,docs:[{id:'mercado-livre'}]})})})}),doc:path=>({get:async()=>{const f=globalThis.catalogImportFixture;const data=path.startsWith('products/')?f.product:f.mapping;return {id:path.split('/').at(-1),exists:!!data,data:()=>data};}})});
test('concurrent creation reloads stable product and adds only the missing offer; repeating updates the same offer',async()=>{
 const f=globalThis.catalogImportFixture={product:product(),mapping:null,calls:0,failOnce:true};
 const first=await persistImportedProduct(db(),{uid:'actor'},'mercadolivre',collected(),null,'cafeteiras','');
 assert.equal(first.created,false);assert.equal(f.calls,2);assert.equal(first.product.id,'catalog-stable');assert.equal(first.product.offers.length,2);
 const replay=await persistImportedProduct(db(),{uid:'actor'},'mercadolivre',{...collected(),price:250},first.product,'cafeteiras','');
 assert.equal(replay.product.offers.length,2);assert.equal(replay.product.offers.find(offer=>offer.storeId==='mercado-livre').price,250);
 assert.equal(replay.product.description,'Editorial description');
});
test('a source identity already mapped to another target is never silently retargeted on conflict',async()=>{
 const f=globalThis.catalogImportFixture={product:product(),mapping:{productId:'another-product'},calls:0,failOnce:true};
 await assert.rejects(persistImportedProduct(db(),{uid:'actor'},'mercadolivre',collected(),product(),'cafeteiras','','offer'),/revision conflict/);
 assert.equal(f.calls,1);
});
test('pending decisions do not create or save; safe and new decisions preserve their existing/stable identities',async()=>{
 const f=globalThis.catalogImportFixture={product:product(),mapping:null,calls:0,failOnce:false,decision:{status:'pending'}};
 await assert.rejects(findImportProduct(db(),'mercadolivre',collected(),'cafeteiras'),/pending review/);assert.equal(f.calls,0);
 f.decision={status:'new',creation_id:'catalog-stable',decision_id:'decision-new'};const incoming=collected();assert.equal(await findImportProduct(db(),'mercadolivre',incoming,'cafeteiras'),null);assert.equal(incoming.catalogProductId,'catalog-stable');
 f.decision={status:'matched',product_id:'catalog-stable',decision_id:'decision-match'};assert.equal((await findImportProduct(db(),'mercadolivre',collected(),'cafeteiras')).id,'catalog-stable');
});

test('opportunistic creation publishes immediately, while normal manual imports stay drafts',async()=>{
 for(const publishNew of [false,true]){
  globalThis.catalogImportFixture={product:null,mapping:null,calls:0,failOnce:false};
  const result=await persistImportedProduct(db(),{uid:'actor'},'mercadolivre',collected(),null,'cafeteiras','https://image.example/product.webp','import',undefined,false,false,publishNew);
  assert.equal(result.created,true);assert.equal(result.product.isActive,publishNew);
 }
});
