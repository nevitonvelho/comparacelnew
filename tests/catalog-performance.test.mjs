import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFile} from 'node:fs/promises';
const compile=async file=>import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(await readFile(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const {createCatalogSnapshot}=await compile('lib/catalog-snapshot.ts');
const {catalogSummary}=await compile('lib/catalog-summary.ts');
test('concurrent requests share a read; expiry, rejection and invalidation reload correctly',async()=>{
 let now=0,reads=0,fail=false;
 const snapshot=createCatalogSnapshot(async()=>{reads++;if(fail)throw new Error('offline');return reads;},5,()=>now);
 assert.deepEqual(await Promise.all(Array.from({length:20},()=>snapshot.get())),Array(20).fill(1));
 now=6;assert.equal(await snapshot.get(),2);
 snapshot.clear();fail=true;await assert.rejects(snapshot.get(),/offline/);
 fail=false;assert.equal(await snapshot.get(),4);
 let resolve;const loading=createCatalogSnapshot(()=>new Promise(r=>resolve=r));
 const pending=loading.get();await Promise.resolve();loading.clear();resolve('obsolete');await pending;
 const fresh=loading.get();await Promise.resolve();resolve('new');assert.equal(await fresh,'new');
});
test('catalogue summaries keep price, identity and spec count without full ficha payloads',()=>{
 const product={id:'a',name:'A',brand:'B',category:'c',score:'7',price:2,imageUrl:null,label:'Ficha',specs:[{name:'RAM'}],description:'long '.repeat(5000),seoSections:[{body:'long'}],offers:[{url:'https://store.test',price:2,available:true}],highlights:[{kind:'pro',text:'Good'}]};
 const summary=catalogSummary(product);
 assert.equal(summary.specCount,1);assert.deepEqual(summary.specs,[]);assert.equal(summary.description,undefined);
 assert.deepEqual(summary.offers,product.offers);assert.equal(product.specs.length,1);
 assert(Buffer.byteLength(JSON.stringify(summary))<Buffer.byteLength(JSON.stringify(product))/10);
});
test('server bootstrap is bounded per category and retains editorial leaders',async()=>{
 const {catalogPreview}=await compile('lib/catalog-summary.ts');
 const products=Array.from({length:2400},(_,i)=>({id:'p'+i,category:'c'+(i%20),score:i===2399?'10,0':'0,0',specs:[]}));
 const preview=catalogPreview(products);
 assert(preview.length<=132);assert(preview.some(p=>p.id==='p2399'));
 assert.equal(new Set(preview.map(p=>p.category)).size,20);
});
test('browser requests share the full catalogue; explicit invalidation reloads it',async()=>{
 const {loadProducts,clearProductsCache}=await compile('lib/products.ts');
 const original=globalThis.fetch;let calls=0;
 try{
  globalThis.fetch=async()=>{calls++;return Response.json([{id:'p'+calls}]);};
  const first=await Promise.all([loadProducts(),loadProducts(),loadProducts()]);assert.equal(calls,1);assert(first.every(items=>items[0].id==='p1'));
  await loadProducts();assert.equal(calls,1);
  clearProductsCache();assert.equal((await loadProducts())[0].id,'p2');assert.equal(calls,2);
 }finally{globalThis.fetch=original;}
});

