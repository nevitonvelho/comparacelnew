// Explicit opt-in: runs only against the isolated local OpenSearch test service.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {loadModule} from './helpers/catalog-search-modules.mjs';
const endpoint=process.env.OPENSEARCH_TEST_URL;
if(endpoint!=='http://127.0.0.1:19200')throw new Error('Set OPENSEARCH_TEST_URL=http://127.0.0.1:19200 for the isolated test service.');
process.env.OPENSEARCH_ENABLED='true';process.env.OPENSEARCH_URL=endpoint;process.env.OPENSEARCH_INDEX='comparacel-test-'+randomUUID().slice(0,8);
const {rebuildCatalogSearch,searchCatalogIndex,catalogIdentityCandidates}=await loadModule('catalog-search');
const {openSearchRequest}=await loadModule('opensearch');
const {flushCatalogSearchQueue}=await loadModule('catalog-search-sync');
const data=new Map();
const gtin='7891234567895';
for(const [id,name,active,ean] of [['galaxy','Samsung Galaxy S25 256GB Preto',true,gtin],['galaxy-copy','Smartphone Samsung Galaxy S25 256 GB Preto',true,gtin],['galaxy-variant','Samsung Galaxy S25 128GB Preto',true,gtin],['draft','Samsung Galaxy S25 512GB Preto',false,''],['adapter','Adaptador Samsung',false,'']])data.set('products/'+id,{name,brandName:'Samsung',categorySlug:'celulares',isActive:active,adminRevision:1,bestPriceCents:100000,specs:ean?[{name:'EAN',keySlug:'ean',display:ean}]:[]});
const ref=path=>({id:path.split('/').at(-1),path});
const snap=path=>{const value=structuredClone(data.get(path));return {...ref(path),ref:ref(path),exists:value!==undefined,data:()=>value};};
function query(collection){let after='',limit=100;const q={select:()=>q,orderBy:()=>q,startAfter:value=>{after=value;return q;},limit:value=>{limit=value;return q;},get:async()=>{const docs=[...data.keys()].filter(path=>path.startsWith(collection+'/')&&path.split('/').length===2 && path.split('/')[1]>after).sort().slice(0,limit).map(snap);return {docs,size:docs.length,empty:!docs.length};}};return q;}
const db={doc:ref,collection:query,getAll:async(...refs)=>refs.map(r=>snap(r.path)),runTransaction:async fn=>fn({get:async r=>snap(r.path),set:(r,value)=>data.set(r.path,value),delete:r=>data.delete(r.path)})};
let failureMode=false;
const originalGet=db.collection;
try{
 const first=await rebuildCatalogSearch(db);assert.equal(first.indexed,4,'curated-out adapter is not indexed');
 const publicHits=await searchCatalogIndex({text:'Samsung Galaxy',category:'celulares'});assert.equal(publicHits.length,3,'drafts are not public');
 const {searchProduct}=await loadModule('catalog-search-model');
 const candidates=await catalogIdentityCandidates(db,searchProduct('galaxy',data.get('products/galaxy')).identity,{excludeId:'galaxy',activeOnly:false});
 assert.equal(candidates.find(c=>c.id==='galaxy-copy').decision.relation,'same');assert.equal(candidates.find(c=>c.id==='galaxy-variant').decision.relation,'different');
 // A rebuild removes documents no longer present; alias moves as one operation.
 data.delete('products/galaxy-copy');const second=await rebuildCatalogSearch(db);assert.notEqual(second.index,first.index);
 const after=await searchCatalogIndex({text:'Samsung Galaxy',category:'celulares'});assert(!after.some(h=>h.id==='galaxy-copy'));
 // A rebuild failure must not replace the last good index.
 db.collection=path=>{if(failureMode && path==='products')throw new Error('simulated database failure');return originalGet(path);};
 failureMode=true;await assert.rejects(rebuildCatalogSearch(db),/simulated/);failureMode=false;
 assert((await searchCatalogIndex({text:'Samsung Galaxy',category:'celulares'})).length>0);
 // A deleted product is removed through the durable queue.
 data.delete('products/galaxy-variant');data.set('catalogSearchQueue/galaxy-variant',{token:'delete-token'});
 assert.equal((await flushCatalogSearchQueue(db)).updated,1);assert(!data.has('catalogSearchQueue/galaxy-variant'));
 assert(!(await searchCatalogIndex({text:'Samsung Galaxy',category:'celulares'})).some(h=>h.id==='galaxy-variant'));
 // Concurrent edits leave the newer queue entry pending for the next run.
 data.set('catalogSearchQueue/galaxy',{token:'old-job'});
 const getAll=db.getAll;let concurrent=true;
 db.getAll=async(...refs)=>{const docs=await getAll(...refs);if(concurrent){concurrent=false;data.set('catalogSearchQueue/galaxy',{token:'new-job'});}return docs;};
 await flushCatalogSearchQueue(db);assert.equal(data.get('catalogSearchQueue/galaxy').token,'new-job');
 await flushCatalogSearchQueue(db);assert(!data.has('catalogSearchQueue/galaxy'));db.getAll=getAll;
 // Stale index entries are checked against MySQL before candidate delivery.
 data.delete('products/galaxy');
 assert.equal((await catalogIdentityCandidates(db,searchProduct('draft',data.get('products/draft')).identity,{activeOnly:true})).length,0);
 console.log('OpenSearch 3.9.0 integration passed: real mappings, bulk index, atomic aliases, filters, matching, failed rebuild protection, durable deletions and stale-document validation.');
}finally{
 const indices=await openSearchRequest('GET','/_cat/indices/'+process.env.OPENSEARCH_INDEX+'-*?format=json').catch(()=>[]);
 for(const index of indices)await openSearchRequest('DELETE','/'+index.index);
}
