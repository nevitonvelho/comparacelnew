import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
async function load(path,deps){let source=compile(await readFile(path,'utf8')).replace('import "server-only";','');for(const[k,v]of Object.entries(deps))source=source.replaceAll(JSON.stringify(k),JSON.stringify(v));return import(url(source));}
const modelUrl=url(compile(await readFile('lib/admin-model.ts','utf8')));
const storeUrl=url('export const adminProductFromData=(_id,data)=>data;export async function saveAdminProduct(_db,_actor,value,_creating,_now,source){const f=globalThis.awinSyncFixture;if(f.conflict)throw new Error("Revision conflict");f.writes.push(structuredClone(value));f.values.set("products/modelo",{...value,revision:value.revision+1});const old=f.values.get("adminImportSources/awin-source");f.values.set("adminImportSources/awin-source",{...old,awinFeedUpdatedAt:source.awinFeed.updatedAt});return value;}');
const sync=await load('lib/awin-sync.ts',{'firebase-admin/firestore':url('export const FieldPath={documentId:()=>"__name__"};'),'./admin-model':modelUrl,'./admin-store':storeUrl,'./awin':url('export const awinConfigured=()=>globalThis.awinSyncFixture.enabled;export const readAwinProgrammes=async()=>[{id:17729}];'),'./awin-feed':url('export const awinFeedConfigured=()=>true;export const readAwinFeeds=async()=>[globalThis.awinSyncFixture.feed];export const readAwinFeedProducts=async()=>{const f=globalThis.awinSyncFixture;f.downloads++;if(f.downloadError)throw new Error("Invalid or empty feed");return f.rows;};')});
function fixture(options={}){
 const values=new Map(),writes=[];
 const product={id:'modelo',revision:2,name:'Modelo',description:'Texto manual',isActive:true,metaTitle:'SEO manual',offers:[{id:'target',storeId:'kabum',externalId:'AWIN17729-source',price:150,available:true,url:'https://www.awin1.com/pclick.php?p=123&a=1566116&m=17729'},{id:'other',storeId:'amazon',price:200,available:true,url:'https://amazon.com.br/dp/B000000001'}]};
 values.set('products/modelo',product);
 values.set('adminImportSources/awin-source',{productId:'modelo',externalId:'AWIN17729-source',awinAdvertiserId:17729,awinFeedId:'46967',awinProductId:'123',awinDestinationUrl:'https://www.kabum.com.br/produto/1/modelo',awinFeedUpdatedAt:'previous',awinOfferId:'target',awinStoreId:'kabum'});
 const snapshot=path=>({id:path.split('/').at(-1),exists:values.has(path),data:()=>structuredClone(values.get(path))});
 const tx={get:async ref=>snapshot(ref.path),set:(ref,value)=>values.set(ref.path,structuredClone(value))};
 const db={doc:path=>({path,get:async()=>snapshot(path)}),runTransaction:async operation=>operation(tx),collection:()=>({where(){return this;},orderBy(){return this;},async get(){return {docs:[snapshot('adminImportSources/awin-source')]};}})};
 const f={enabled:true,values,writes,downloads:0,feed:{id:'46967',advertiserId:17729,updatedAt:'current',fresh:true},rows:[{id:'123',price:100,inStock:true}],db,...options};globalThis.awinSyncFixture=f;return f;
}
test('sync updates only linked offers, preserves editorial fields and does not recapture the same feed version',async()=>{
 const f=fixture();const result=await sync.syncAwinOffers(f.db);assert.equal(result.updated,1);assert.equal(f.writes[0].offers[0].price,100);assert.equal(f.writes[0].offers[1].price,200);assert.equal(f.writes[0].description,'Texto manual');assert.equal(f.writes[0].metaTitle,'SEO manual');assert.equal(f.writes[0].isActive,true);
 await sync.syncAwinOffers(f.db);assert.equal(f.writes.length,1);assert.equal(f.downloads,1);
});
test('stale or invalid empty feeds cannot change live prices or hide offers',async()=>{
 const f=fixture();f.feed.fresh=false;await sync.syncAwinOffers(f.db);assert.equal(f.writes.length,0);assert.equal(f.downloads,0);
 const invalid=fixture({downloadError:true});await assert.rejects(sync.syncAwinOffers(invalid.db));assert.equal(invalid.writes.length,0);assert.equal(invalid.values.get('adminAwinFeedSync/job').lockUntil,0);
});
test('missing products are hidden, other stores remain intact and unknown stock cannot reactivate hidden offers',async()=>{
 const f=fixture({rows:[{id:'different',price:100,inStock:true}]});const result=await sync.syncAwinOffers(f.db);assert.equal(result.hidden,1);assert.equal(f.writes[0].offers[0].available,false);assert.equal(f.writes[0].offers[1].available,true);
 f.feed.updatedAt='newer';f.rows=[{id:'123',price:90,inStock:null}];await sync.syncAwinOffers(f.db);assert.equal(f.writes.at(-1).offers[0].available,false);
 f.feed.updatedAt='latest';f.rows[0].inStock=true;await sync.syncAwinOffers(f.db);assert.equal(f.writes.at(-1).offers[0].available,true);assert.equal(f.writes.at(-1).offers[0].price,90);
});
test('removed offers are not recreated, concurrent jobs are blocked and revision conflicts do not overwrite staff edits',async()=>{
 let f=fixture();f.values.get('products/modelo').offers.shift();await sync.syncAwinOffers(f.db);assert.equal(f.writes.length,0);
 f=fixture();f.values.set('adminAwinFeedSync/job',{lease:'other',lockUntil:Date.now()+60000});await assert.rejects(sync.syncAwinOffers(f.db),error=>error.status===429);assert.equal(f.writes.length,0);
 f=fixture({conflict:true});const result=await sync.syncAwinOffers(f.db);assert.equal(result.failed,1);assert.equal(f.writes.length,0);assert.equal(f.values.get('adminImportSources/awin-source').awinFeedUpdatedAt,'previous');
});
const priorSecret=process.env.CRON_SECRET;process.env.CRON_SECRET='s'.repeat(40);
const route=await load('server/api/cron/awin/route.ts',{'@/lib/http':import.meta.resolve('./helpers/http.mjs'),'@/lib/admin-model':modelUrl,'@/lib/firebase/admin':url('export const getAdminDatabase=()=>({});'),'@/lib/awin-sync':url('export const syncAwinOffers=async()=>{globalThis.awinCronCalls=(globalThis.awinCronCalls||0)+1;return {updated:0,hidden:0};};'),'@/lib/server-catalog':url('export const invalidateServerCatalog=()=>{};')});
test('cron requires the exact private credential, including safe rejection of non-ASCII input',async()=>{
 globalThis.awinCronCalls=0;
 for(const token of ['', 'Bearer '+ 'x'.repeat(40),'Bearer '+'é'.repeat(40)])assert.equal((await route.POST(new Request('https://site.test/api/cron/awin',{method:'POST',headers:{authorization:token}}))).status,401);
 assert.equal(globalThis.awinCronCalls,0);
 assert.equal((await route.POST(new Request('https://site.test/api/cron/awin',{method:'POST',headers:{authorization:'Bearer '+'s'.repeat(40)}}))).status,200);assert.equal(globalThis.awinCronCalls,1);
});
test.after(()=>{if(priorSecret===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=priorSecret;});
