import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import ts from 'typescript';
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const source=compile(await readFile('lib/public-rankings.ts','utf8')).replace(/(['"])\.\/product-model\1/,JSON.stringify(url('export const comparisonSlug=ids=>[...ids].sort().join("-vs-");')));
const {comparisonRanking,productRanking}=await import(url(source));
const product=(id,category='celulares',aliases=[])=>({id,name:`Produto ${id}`,brand:'Marca',category,aliases,imageUrl:null,price:100,description:'PRIVATE EDITORIAL',specs:[],offers:[]});
test('comparisons merge aliases and reversed pairs while excluding unavailable, repeated and incompatible products',()=>{
 const rows=[{id:'a',productIds:['old-a','b'],views:12,updatedAt:1},{id:'b',productIds:['b','a'],views:5,updatedAt:2},{id:'c',productIds:['a','old-a'],views:999,updatedAt:3},{id:'d',productIds:['a','missing'],views:999,updatedAt:3},{id:'e',productIds:['a','tv'],views:999,updatedAt:3}];
 const ranking=comparisonRanking(rows,[product('a','celulares',['old-a']),product('b'),product('tv','televisoes')]);assert.equal(ranking.length,1);assert.equal(ranking[0].views,17);assert.equal(ranking[0].id,'a-vs-b');assert.equal(ranking[0].updatedAt,2);assert.equal(ranking[0].products[0].description,undefined);
});
test('top 50 uses real visits, merges migrated aliases and never fills missing ranks with invented products',()=>{
 const catalog=Array.from({length:60},(_,i)=>product(`p-${String(i).padStart(2,'0')}`));
 const rows=catalog.map((p,i)=>({id:p.id,views:i+1}));
 assert.equal(productRanking(rows,catalog).length,50);assert.equal(productRanking(rows,catalog)[0].views,60);assert.equal(productRanking(rows,catalog).at(-1).rank,50);
 assert.deepEqual(productRanking([{id:'missing',views:100},{id:'p-00',views:0},{id:'p-01',views:-4}],catalog),[]);
 const merged=productRanking([{id:'a',views:2},{id:'old-a',views:3}],[product('a','celulares',['old-a'])]);assert.equal(merged.length,1);assert.equal(merged[0].views,5);
});
let api=compile(await readFile('server/api/popular-comparisons/route.ts','utf8'));
api=api.replace(/(['"])@\/lib\/http\1/,JSON.stringify(url('export const ServerResponse={json:(body,options={})=>({body,status:options.status??200})};'))).replace(/(['"])@\/lib\/server-rankings\1/,JSON.stringify(url('export const getComparisonRanking=async()=>globalThis.rankingsFixture;'))).replace(/(['"])@\/lib\/product-model\1/,JSON.stringify(url('export const categoryNames={celulares:"Celulares",televisoes:"TVs"};')));
const {GET}=await import(url(api));const request=q=>({urlInfo:{searchParams:new URLSearchParams(q)}});
test('comparison API paginates beyond twelve and preserves filters and period selection',async()=>{
 globalThis.rankingsFixture=Array.from({length:53},(_,i)=>({id:`pair-${i}`,category:i===52?'televisoes':'celulares',products:[{name:`Celular ${i}`,brand:'Marca'}]}));
 const first=await GET(request('period=all'));assert.equal(first.body.comparisons.length,24);assert.equal(first.body.total,53);assert.equal(first.body.hasMore,true);assert.equal(first.body.periodDays,null);
 const third=await GET(request('period=all&page=3'));assert.equal(third.body.comparisons.length,5);assert.equal(third.body.hasMore,false);
 assert.equal((await GET(request('category=televisoes'))).body.total,1);assert.equal((await GET(request('q=Celular%2052'))).body.total,1);
 assert.equal((await GET(request('page=-1'))).status,400);assert.equal((await GET(request('period=fake'))).status,400);
});
