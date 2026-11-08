import test from 'node:test';
import assert from 'node:assert/strict';
import {loadModule} from './helpers/catalog-search-modules.mjs';
const {productIdentity,compareProductIdentity,validGtin}=await loadModule('product-identity');
const {catalogSearchQuery,searchProduct}=await loadModule('catalog-search-model');
const {previewProductMerge,mergeCatalogProducts}=await loadModule('catalog-product-merge');
const gtin='7891234567895';
const product=(name='Samsung Galaxy S25 256GB Preto',extra={})=>({name,brandName:'Samsung',categorySlug:'celulares',adminRevision:1,isActive:true,bestPriceCents:100000,specs:[{keySlug:'ean',name:'EAN',group:'Identificação',display:gtin,value_text:gtin}],offers:[],...extra});
const identity=p=>searchProduct('product',p).identity;
test('identity accepts valid GTINs, normalizes UPC and rejects checksum errors',()=>{
 assert(validGtin(gtin));assert(!validGtin('0000000000000'));assert(!validGtin('7891234567890'));
 assert.equal(productIdentity({name:'A',specs:[{name:'EAN',value:gtin}]}).gtins[0],'0'+gtin);
 assert.deepEqual(productIdentity({name:'A',specs:[{name:'EAN',value:'bad123'}]}).gtins,[]);
});
test('same verified identifier still cannot merge conflicting storage, models, color, voltage, condition, size or edition',()=>{
 const a=identity(product());assert.equal(compareProductIdentity(a,identity(product('Smartphone Samsung Galaxy S25 256 GB Preto'))).relation,'same');
 for(const name of ['Samsung Galaxy S25 128GB Preto','Samsung Galaxy S24 256GB Preto','Samsung Galaxy S25 Ultra 256GB Preto','Samsung Galaxy S25 256GB Azul','Samsung Galaxy S25 256GB Preto usado'])assert.equal(compareProductIdentity(a,identity(product(name))).relation,'different',name);
 const base=product('Samsung TV 32PHG6910/78 32 polegadas 127V');
 assert.equal(compareProductIdentity(identity(base),identity(product(base.name.replace('127V','220V')))).relation,'different');
 assert.equal(compareProductIdentity(identity(base),identity(product(base.name.replace('/78','/79')))).relation,'different','regional suffix is not removed');
 assert.equal(compareProductIdentity(identity(product('Apple Watch Series 10 46mm GPS')),identity(product('Apple Watch Series 10 42mm GPS'))).relation,'different');
 const invalid=product(undefined,{specs:[]});assert.equal(compareProductIdentity(identity(invalid),identity(invalid)).relation,'similar','same title does not prove exact identity');
});
test('index queries isolate category and active documents; exact codes have priority',()=>{
 const query=catalogSearchQuery({text:'Celular',identity:identity(product()),category:'celulares',excludeId:'a',limit:999});
 assert.equal(query.size,30);assert.deepEqual(query.query.bool.filter,[{term:{active:true}},{term:{category:'celulares'}}]);
 assert(query.query.bool.should.some(s=>s.constant_score?.filter?.terms?.['identity.gtins']));
 const indexed=searchProduct('a',product());assert.equal(indexed.identity.brand,'samsung');assert.equal(Object.hasOwn(indexed,'offers'),false,'affiliate URLs are not indexed');
});
function memoryDb(initial){
 const state=new Map(Object.entries(initial).map(([path,data])=>[path,structuredClone(data)]));let generated=0;
 const ref=path=>({path,id:path.split('/').at(-1)});
 const snapshot=path=>({...ref(path),ref:ref(path),exists:state.has(path),data:()=>state.get(path)});
 const writes=[];
 const db={doc:ref,collection:path=>({doc:()=>ref(path+'/generated-'+(++generated)),where:(field,_op,value)=>({kind:'query',path,field,value})}),runTransaction:async fn=>{
  const pending=[];
  const tx={getAll:async(...refs)=>refs.map(r=>snapshot(r.path)),get:async r=>r.kind==='query'?{docs:[...state].filter(([path,data])=>path.startsWith(r.path+'/')&&data[r.field]===r.value).map(([path])=>snapshot(path)),get size(){return this.docs.length;}}:snapshot(r.path),create:(r,data)=>pending.push(['create',r.path,data]),update:(r,data)=>pending.push(['update',r.path,data])};
  const result=await fn(tx);
  for(const [op,path,data]of pending){writes.push([op,path]);state.set(path,op==='update'?{...state.get(path),...data}:data);}return result;
 }};return {db,state,writes};
}
test('reviewed merge archives source, keeps destination fields and affiliate links, redirects imports and creates recovery record',async()=>{
 const source=product(undefined,{description:'Texto origem',offers:[{id:'same-id',storeId:'amazon',url:'https://amazon.com.br/dp/B000000001?tag=owner-20',priceCents:120000,is_available:true,external_id:'ASIN1'}]}),target=product(undefined,{description:'Texto editorial',offers:[{id:'same-id',storeId:'kabum',url:'https://www.awin1.com/cread.php?awinaffid=owner',priceCents:100000,is_available:true}]});
 const {db,state}=memoryDb({'products/source':source,'products/target':target,'adminImportSources/amazon-ASIN1':{productId:'source',awinOfferId:'same-id'}});
 const preview=previewProductMerge('source',source,'target',target);assert(preview.canMerge);
 const result=await mergeCatalogProducts(db,{uid:'reviewer'},{sourceId:'source',targetId:'target',sourceRevision:1,targetRevision:1,confirmed:true});
 assert.equal(result.offers,2);assert.equal(state.get('products/source').mergedInto,'target');assert.equal(state.get('products/source').isActive,false);
 assert.equal(state.get('products/target').description,'Texto editorial');assert.deepEqual(state.get('products/target').mergedProductIds,['source']);
 assert.equal(state.get('products/target').offers[1].url,source.offers[0].url);assert.notEqual(state.get('products/target').offers[1].id,'same-id');
 assert.equal(state.get('adminImportSources/amazon-ASIN1').productId,'target');assert.equal(state.get('adminImportSources/amazon-ASIN1').awinOfferId,state.get('products/target').offers[1].id);
 assert.deepEqual(state.get('productMerges/'+result.mergeId).sourceBefore,source);
});
test('similar variants, stale revisions and missing confirmation never write',async()=>{
 for(const changes of [{sourceRevision:0},{confirmed:false},{different:true}]){
  const {db,writes}=memoryDb({'products/source':product(),'products/target':product(changes.different?'Samsung Galaxy S25 128GB Preto':undefined)});
  await assert.rejects(mergeCatalogProducts(db,{uid:'reviewer'},{sourceId:'source',targetId:'target',sourceRevision:1,targetRevision:1,confirmed:true,...changes}));assert.equal(writes.length,0);
 }
});
test('search transport rejects remote cleartext, embedded credentials and redirects; credentials stay in headers',async()=>{
 const {openSearchRequest}=await loadModule('opensearch');
 const keys=['OPENSEARCH_ENABLED','OPENSEARCH_URL','OPENSEARCH_USERNAME','OPENSEARCH_PASSWORD'];const old=Object.fromEntries(keys.map(key=>[key,process.env[key]])),fetch=globalThis.fetch;
 try{
  process.env.OPENSEARCH_ENABLED='true';process.env.OPENSEARCH_USERNAME='service';process.env.OPENSEARCH_PASSWORD='private-test-password';
  let calls=0;
  globalThis.fetch=async(url,options)=>{calls++;assert.equal(new URL(url).username,'');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Basic '+Buffer.from('service:private-test-password').toString('base64'));return Response.json({ok:true});};
  for(const endpoint of ['http://remote.example','https://user:secret@search.example','https://search.example/path','https://search.example/?secret=bad']){process.env.OPENSEARCH_URL=endpoint;await assert.rejects(openSearchRequest('GET','/_count'));}
  assert.equal(calls,0);
  process.env.OPENSEARCH_URL='https://search.example/';assert.deepEqual(await openSearchRequest('GET','/_count'),{ok:true});
  globalThis.fetch=async()=>{throw new Error('sensitive backend failure');};await assert.rejects(openSearchRequest('GET','/_count'),error=>!error.message.includes('sensitive'));
 }finally{globalThis.fetch=fetch;for(const key of keys)if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}
});

test('family grouping preserves per-offer variants, recovery snapshots and aliases without changing exact merge rules',async()=>{
 const source=product('Samsung Galaxy S25 128GB Azul',{specs:[],offers:[{id:'one',storeId:'amazon',url:'https://amazon.com.br/dp/B000000001?tag=owner-20',priceCents:100000,is_available:true}]}),target=product('Samsung Galaxy S25 256GB Preto',{specs:[],offers:[{id:'two',storeId:'magalu',url:'https://magazinevoce.com.br/a',priceCents:150000,is_available:true}]});
 const {db,state}=memoryDb({'products/source':source,'products/target':target});
 await mergeCatalogProducts(db,{uid:'family-migration'},{sourceId:'source',targetId:'target',sourceRevision:1,targetRevision:1,confirmed:true,family:true});
 const merged=state.get('products/target');
 assert.equal(merged.familyGrouped,true);assert.equal(merged.offers[0].variantName,target.name);assert.equal(merged.offers[1].variantName,source.name);
 assert.equal(state.get('products/source').mergedInto,'target');assert.deepEqual(merged.mergedProductIds,['source']);
 const bad=memoryDb({'products/source':source,'products/target':product('Samsung Galaxy S24 256GB Preto',{specs:[]})});
 await assert.rejects(mergeCatalogProducts(bad.db,{uid:'test'},{sourceId:'source',targetId:'target',sourceRevision:1,targetRevision:1,confirmed:true,family:true}));assert.equal(bad.writes.length,0);
});

test('category browsing lists active products while an unfiltered empty search stays empty',()=>{
 const query=catalogSearchQuery({category:'videogames',activeOnly:true,limit:30});
 assert.deepEqual(query.query.bool.must,[{match_all:{}}]);
 assert(query.query.bool.filter.some(filter=>filter.term?.category==='videogames'));
 assert(query.query.bool.filter.some(filter=>filter.term?.active===true));
 assert.deepEqual(catalogSearchQuery({}).query.bool.must,[{match_none:{}}]);
});
