import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {ServerRequest,ServerResponse} from './helpers/http.mjs';
let state;
const deps = {
 ServerResponse,
 getAdminDatabase:()=>({}), readCategorySettings:async()=>({categories:[]}),
 readServerProduct:async id=>state.product && {...state.product,id},
 getServerPriceHistory:async()=>{if(state.historyError)throw Error('offline');return [{date:'2026-01-01',price:100,storeId:'a'}];},
 readProductMetrics:async()=>null,
};
globalThis.__mobileApiDeps=deps;
const source=ts.transpileModule(await readFile('server/api/mobile/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/^import .*;\s*$/gm,'');
const {GET}=await import(`data:text/javascript;base64,${Buffer.from('const {ServerResponse,getAdminDatabase,readCategorySettings,readServerProduct,getServerPriceHistory,readProductMetrics}=globalThis.__mobileApiDeps;\n'+source).toString('base64')}`);
const request=id=>new ServerRequest('https://comparacel.example/api/mobile'+(id?'?product='+encodeURIComponent(id):''));
test('mobile detail returns public specs and preserves affiliate links',async()=>{
 state={product:{id:'p',specs:[{name:'RAM',display:'8 GB'}],offers:[{url:'https://store.example/p?tag=affiliate-20'}]}};
 const response=await GET(request('p')); const body=await response.json();
 assert.equal(response.status,200);assert.equal(response.headers.get('access-control-allow-origin'),'*');
 assert.equal(body.product.specs[0].display,'8 GB');assert.equal(body.product.offers[0].url,state.product.offers[0].url);assert.equal(body.history[0].price,100);
});
test('history failure preserves details and marks chart unavailable',async()=>{
 state={product:{id:'p'},historyError:true}; const response=await GET(request('p'));const body=await response.json();
 assert.equal(response.status,200);assert.equal(body.product.id,'p');assert.equal(body.historyUnavailable,true);assert.deepEqual(body.history,[]);
});
test('missing and identity-review products are not exposed',async()=>{
 for(const product of [null,{identityReviewRequired:true}]) {state={product}; assert.equal((await GET(request('p'))).status,404);}
 assert.equal((await GET(request('../private'))).status,400);
});
