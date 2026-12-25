import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const adminUrl=url(compile(await readFile('lib/admin-model.ts','utf8')));
const modelUrl=url(compile(await readFile('lib/admin-import-model.ts','utf8')).replace('"./admin-model"',JSON.stringify(adminUrl)));
const specQualityUrl=url(compile(await readFile('lib/spec-quality.ts','utf8')));
const captureUrl=url(compile(await readFile('lib/product-capture.ts','utf8')).replace('"./admin-model"',JSON.stringify(adminUrl)).replace('"./admin-import-model"',JSON.stringify(modelUrl)).replace('"./spec-quality"',JSON.stringify(specQualityUrl)));
const {validateProductCapture,collectedFromProductCapture}=await import(captureUrl);
const capture={version:1,source:'mercadolivre',pageUrl:'https://www.mercadolivre.com.br/p/MLB12345',capturedAt:new Date().toISOString(),name:'Lavadora',brand:'Electrolux',description:'Descrição',price:2089.90,condition:'pix',imageUrl:'',specs:[{name:'Capacidade',value:'18 kg'}]};
test('Collected data preserves affiliate URL, cents, Pix and technical specifications',()=>{
  const result=collectedFromProductCapture(validateProductCapture(capture),'https://meli.la/affiliate https://www.mercadolivre.com.br/p/MLB12345');
  assert.equal(result.buyUrl,'https://meli.la/affiliate');assert.equal(result.externalId,'MLB12345');assert.equal(result.price,2089.90);assert.equal(result.priceCondition,'pix');assert.equal(result.specs[0].value,'18');assert.equal(result.specs[0].unit,'kg');
  assert.throws(()=>collectedFromProductCapture(capture,'https://meli.la/affiliate https://www.mercadolivre.com.br/p/MLB99999'));
});
test('Amazon and direct Mercado advertisements retain their source identifiers',()=>{
  const amazon=validateProductCapture({...capture,source:'amazon',condition:'standard',pageUrl:'https://www.amazon.com.br/dp/B0F5X5GYK3'});
  assert.equal(collectedFromProductCapture(amazon,'https://amzn.to/affiliate').externalId,'B0F5X5GYK3');
  assert.throws(()=>collectedFromProductCapture(amazon,'https://www.amazon.com.br/dp/B012345678'));
  const item=validateProductCapture({...capture,pageUrl:'https://produto.mercadolivre.com.br/MLB-12345-produto-_JM'});
  assert.equal(collectedFromProductCapture(item,'https://meli.la/affiliate '+item.pageUrl).externalId,'item-MLB12345');
});
test('Invalid, unrelated and expired captures never reach persistence',()=>{
  for(const changes of [{price:null},{price:0},{price:NaN},{source:'other'},{pageUrl:'https://evil.example/p/MLB12345'},{pageUrl:'https://meli.la/short'},{capturedAt:new Date(Date.now()-86400001).toISOString()},{specs:[{name:'x',value:42}]}])assert.throws(()=>validateProductCapture({...capture,...changes}));
  assert.equal(validateProductCapture({...capture,admin:true}).admin,undefined);
});
test('Editorial defaults are supported by explicit specifications; missing values never become drawbacks',()=>{
  const result=collectedFromProductCapture({...capture,specs:[{name:'Com NFC',value:'Sim'},{name:'Inclui carregador',value:'Não'},{name:'Com 5G',value:'Não informado'},{name:'Memória interna',value:'128 GB'}]},'https://meli.la/affiliate '+capture.pageUrl);
  assert.deepEqual(result.highlights.map(item=>item.kind),['pro','con']);
  assert.match(result.highlights[0].text,/NFC/);assert.match(result.highlights[1].text,/carregador/);
  assert.equal(collectedFromProductCapture({...capture,specs:[]},capture.pageUrl).highlights.length,0);
});
const keys=new Map();let accountDisabled=false;let permission=true;
globalThis.extensionTest={db:{doc:path=>({set:async data=>keys.set(path,data)}),collection:()=>({where:(_field,_operator,hash)=>({limit:()=>({get:async()=>({docs:[...keys.entries()].filter(([,data])=>data.hash===hash).map(([path,data])=>({id:path.split('/').at(-1),data:()=>data}))})})})})},auth:{getUser:async uid=>({uid,disabled:accountDisabled,emailVerified:true,email:'test@example.com',providerData:[{providerId:'google.com'}]})},access:()=>({permissions:permission?['import.manage']:[]})};
const firebaseUrl=url('export const getAdminDatabase=()=>globalThis.extensionTest.db; export const getAdminAuth=()=>globalThis.extensionTest.auth;');
const apiUrl=url('export const getStaffAccess=async()=>globalThis.extensionTest.access();');
const authUrl=url(compile(await readFile('lib/extension-auth.ts','utf8')).replace('import "server-only";','').replace('"./admin-model"',JSON.stringify(adminUrl)).replace('"./admin-api"',JSON.stringify(apiUrl)).replace('"./firebase/admin"',JSON.stringify(firebaseUrl)).replace('"./laravel-identity"',JSON.stringify(url('export const getApplicationUser=uid=>globalThis.extensionTest.auth.getUser(uid);'))));
const {createExtensionKey,requireExtension,extensionHeaders}=await import(authUrl);
const request=key=>({headers:new Headers({origin:'chrome-extension://'+'a'.repeat(32),authorization:`Bearer ${key}`})});
test('Extension keys are hashed, replaceable, revocable and checked against current permissions',async()=>{
  const first=await createExtensionKey('user');assert.match(first.key,/^ccx_[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify([...keys.values()]).includes(first.key));
  assert.equal((await requireExtension(request(first.key))).uid,'user');
  assert.equal((await requireExtension({headers:new Headers({authorization:`Bearer ${first.key}`})})).uid,'user');
  for(const origin of ['null','http://localhost:3000','https://other.example']) {
    assert.equal((await requireExtension({headers:new Headers({origin,authorization:`Bearer ${first.key}`})})).uid,'user');
    await assert.rejects(requireExtension({headers:new Headers({origin})}));
  }
  await assert.rejects(requireExtension({headers:new Headers()}));
  const second=await createExtensionKey('user');await assert.rejects(requireExtension(request(first.key)));
  permission=false;await assert.rejects(requireExtension(request(second.key)));permission=true;
  accountDisabled=true;await assert.rejects(requireExtension(request(second.key)));accountDisabled=false;
  keys.get('adminExtensionKeys/user').expiresAt=Date.now()-1;await assert.rejects(requireExtension(request(second.key)));
  const third=await createExtensionKey('user');keys.clear();await assert.rejects(requireExtension(request(third.key)));
  assert.equal(extensionHeaders({headers:new Headers({origin:'null'})})['Access-Control-Allow-Origin'],'*');
  assert.equal(extensionHeaders({headers:new Headers()})['Access-Control-Allow-Credentials'],undefined);
});

const productStubUrl=url('export const adminProductFromData=(id,data)=>({...data,id});');
const freshnessUrl=url(compile(await readFile("lib/admin-price-freshness.ts","utf8")));
const extensionProductsUrl=url(compile(await readFile('lib/extension-products.ts','utf8')).replace('"./catalog-search"',JSON.stringify(url('export async function searchCatalogIndex(){return null;}'))).replace('"./catalog-curation"',JSON.stringify(url(compile(await readFile('lib/catalog-curation.ts','utf8'))))).replace('"./admin-model"',JSON.stringify(adminUrl)).replace('"./admin-import-model"',JSON.stringify(modelUrl)).replace('"./admin-store"',JSON.stringify(productStubUrl)).replace('"./admin-price-freshness"',JSON.stringify(freshnessUrl)));
const {lookupExtensionListing,extensionPriceQueue,validateExtensionBatchOffer,extensionProductIdentity,offerMatchesIdentity,lookupExtensionProduct,lookupExtensionProductWithSuggestions,searchExtensionProducts,extensionProductSimilarity,suggestExtensionProducts,detectExtensionCategory,extensionEditUrl,clearExtensionCandidates,catalogBrands}=await import(extensionProductsUrl);
function productDatabase(records,mappings={}) {
  const snapshot=(id,data)=>({id,exists:!!data,data:()=>data});
  const db={scans:0,doc:path=>({get:async()=>{const [collection,id]=path.split('/');return snapshot(id,collection==='products'?records[id]:mappings[id]);}}),collection:()=>({select:()=>({get:async()=>{db.scans++;return {docs:Object.entries(records).map(([id,data])=>snapshot(id,data))};}})})};
  return db;
}
test('unknown extension announcements reuse the lookup scan for suggestions',async()=>{
  const db=productDatabase({phone:{name:'Samsung Galaxy A55 128 GB',offers:[]}});
  const result=await lookupExtensionProductWithSuggestions(db,'amazon','B099999999','Samsung Galaxy A55 128 GB');
  assert.equal(result.product,null);
  assert.equal(result.suggestions[0].id,'phone');
  assert.equal(db.scans,1);
});
test('repeated and concurrent lookups share one catalog read until a write clears it',async()=>{
  const db=productDatabase({phone:{name:'Samsung Galaxy A55 128 GB',offers:[]}});
  await Promise.all([1,2,3].map(()=>lookupExtensionProductWithSuggestions(db,'amazon','B099999999','Samsung Galaxy A55 128 GB')));
  await lookupExtensionListing(db,'amazon',[{pageUrl:'https://www.amazon.com.br/dp/B099999999',name:'Samsung Galaxy A55 128 GB'}]);
  assert.equal(db.scans,1);
  clearExtensionCandidates(db);
  await lookupExtensionProductWithSuggestions(db,'amazon','B099999999','Samsung Galaxy A55 128 GB');
  assert.equal(db.scans,2);
});
test('a cached catalog never resurrects an offer removed from the current product',async()=>{
  const records={phone:{name:'Samsung Galaxy A55 128 GB',offers:[{id:'o',external_id:'B012345678',url:'https://www.amazon.com.br/dp/B012345678'}]}};
  const db=productDatabase(records);
  assert.equal((await lookupExtensionProductWithSuggestions(db,'amazon','B012345678','Samsung Galaxy A55 128 GB')).product?.id,'phone');
  records.phone={...records.phone,offers:[]};
  const after=await lookupExtensionProductWithSuggestions(db,'amazon','B012345678','Samsung Galaxy A55 128 GB');
  assert.equal(after.product,null);
});
test('known mappings need no catalog scan and return complete editorial data',async()=>{
  const product={name:'Phone',offers:[],description:'Manual description',specs:[{value:'manual'}],metaTitle:'Manual SEO'};
  const db=productDatabase({phone:product},{'amazon-B012345678':{productId:'phone'}});
  const result=await lookupExtensionProductWithSuggestions(db,'amazon','B012345678','Phone');
  assert.equal(db.scans,0);
  assert.deepEqual(result.suggestions,[]);
  assert.equal(result.product.metaTitle,'Manual SEO');
  assert.deepEqual(result.product.specs,product.specs);
});
test('extension identifies Amazon, Mercado catalog and item URLs without matching names',async()=>{
  const amazon={name:'Mesmo nome',category:'celulares',offers:[{storeId:'amazon',url:'https://amzn.to/owner',externalId:'B012345678'}]};
  const mercado={name:'Mesmo nome',category:'celulares',offers:[{storeId:'mercado-livre',url:'https://meli.la/owner',externalId:'item-MLB12345'}]};
  const db=productDatabase({amazon,mercado});
  assert.equal(extensionProductIdentity('https://www.amazon.com.br/gp/aw/d/B012345678?tag=owner','amazon'),'B012345678');
  assert.equal(extensionProductIdentity('https://produto.mercadolivre.com.br/MLB-12345-modelo-_JM','mercadolivre'),'item-MLB12345');
  assert.equal((await lookupExtensionProduct(db,'amazon','B012345678')).id,'amazon');
  assert.equal((await lookupExtensionProduct(db,'mercadolivre','item-MLB12345')).id,'mercado');
  assert.equal(await lookupExtensionProduct(db,'mercadolivre','MLB12345'),null);
  assert.equal(await lookupExtensionProduct(db,'amazon','B099999999'),null);
  assert.equal(offerMatchesIdentity({url:'https://www.amazon.com.br/dp/B012345678'},'amazon','B012345678'),true);
  assert.equal(offerMatchesIdentity({url:'https://www.mercadolivre.com.br/p/MLB12345'},'mercadolivre','MLB12345'),true);
  assert.equal(offerMatchesIdentity({url:'https://evil.example/p/MLB12345'},'mercadolivre','MLB12345'),false);
  await assert.rejects(lookupExtensionProduct(productDatabase({a:amazon,b:amazon}),'amazon','B012345678'),/mais de uma/);
});
test('extension mappings recognize cross-store links and search includes drafts with different titles',async()=>{
  const product={name:'Lavadora Electrolux 18 kg',category:'lavadoras',isActive:false,offers:[{storeId:'amazon',externalId:'B012345678',url:'https://amzn.to/owner'}]};
  const db=productDatabase({'lavadora-manual':product},{'mercadolivre-MLB12345':{productId:'lavadora-manual'}});
  assert.equal((await lookupExtensionProduct(db,'mercadolivre','MLB12345')).id,'lavadora-manual');
  const results=await searchExtensionProducts(db,'electrolux 18');
  assert.equal(results.length,1);assert.equal(results[0].id,'lavadora-manual');assert.equal(results[0].offers[0].url,'https://amzn.to/owner');
  assert.equal((await searchExtensionProducts(db,'lavadora-manual')).length,1);
  assert.equal((await searchExtensionProducts(db,'outro modelo')).length,0);
});

const mergeStoreUrl=url(compile(await readFile('lib/admin-import-store.ts','utf8'))
 .replace(/from ["']\.\/product-family["']/g,'from '+JSON.stringify(url(compile(await readFile('lib/product-family.ts','utf8')))))
 .replace(/from ["']\.\/catalog-matching["']/g,'from '+JSON.stringify(url('export async function matchCatalogListing(){};export function pendingMatchError(){};')))
 .replace('"./admin-model"',JSON.stringify(adminUrl))
 .replace('"./admin-store"',JSON.stringify(url('export function adminProductFromData(){};export function createAdminReference(){};export function saveAdminProduct(){};'))));
const {mergeImportedProduct}=await import(mergeStoreUrl);
const routeDependencies={
  '@/lib/automatic-capture': url('export const automaticCaptureCategory=()=>"cafeteiras";'),
  "@/lib/product-family": url(compile(await readFile("lib/product-family.ts","utf8"))),
  "@/lib/offer-mismatch": url(compile(await readFile("lib/offer-mismatch.ts","utf8"))),
  '@/lib/catalog-curation': url(compile(await readFile('lib/catalog-curation.ts','utf8'))),
  '@/lib/catalog-maintenance': url('export const maintainExistingOffer=async()=>({});export const finalizeMaintenanceProduct=async()=>({});export const recordMaintenanceAddedOffer=async()=>{};export const validateMaintenanceRun=()=>{};'),
  'node:crypto': 'node:crypto',
  '@/lib/laravel-storage': url('export const getDownloadURL=async()=>"";'),
  '@/lib/http': url('export class ServerResponse extends Response {static json(body,options){return new ServerResponse(JSON.stringify(body),options);}}'),
  '@/lib/extension-auth': url('export const extensionHeaders=()=>({});export const requireExtension=async()=>({uid:"user"});'),
  '@/lib/admin-model': adminUrl,
  '@/lib/admin-api': url('export const readAdminJson=async request=>request.body;'),
  '@/lib/firebase/admin': url('export const getAdminDatabase=()=>globalThis.extensionRoute.db;export const getAdminBucket=()=>{throw new Error("Unexpected image upload")};'),
  '@/lib/product-capture': captureUrl,
  '@/lib/extension-offer-verification': url('export const verifyExtensionOffer=async()=>({verified:false,searchAvailable:true,decision:{relation:"insufficient"}});'),
  '@/lib/admin-import-store': url('export const findImportProduct=async()=>null;export const persistImportedProduct=async(...args)=>globalThis.extensionRoute.persist(...args);'),
  '@/lib/admin-import-fetch': url('export const fetchImportResource=async()=>{throw new Error("Unexpected image fetch")};'),
  '@/lib/admin-image': url('export const inspectAdminImage=async()=>{};'),
  '@/lib/server-catalog': url('export const invalidateServerCatalog=()=>{globalThis.catalogInvalidations=(globalThis.catalogInvalidations||0)+1;};export const invalidateServerCatalogSoon=()=>{globalThis.deferredInvalidations=(globalThis.deferredInvalidations||0)+1;};export const getServerProducts=async()=>[];'),
  '@/lib/admin-store': productStubUrl,
  '@/lib/extension-products': extensionProductsUrl,
  '@/lib/shopee-affiliate': url('export const shopeeItem=id=>{const m=/^SHP(\\d+)-(\\d+)$/.exec(id);return m&&{shopId:m[1],itemId:m[2]};};export const fetchShopeeAffiliateLink=async item=>globalThis.shopeeLink(item);'),
  '@/lib/amazon-current-price': url('export const amazonAffiliateUrl=asin=>"https://www.amazon.com.br/dp/"+asin+"?tag=comparacel06-20";export const currentAmazonPrice=async(asin,collected,stored)=>{if(globalThis.amazonNow)return globalThis.amazonNow(asin,collected,stored);if(collected===null)throw Object.assign(new Error("sem preço"),{status:409});return collected;};'),
  '@/lib/server-cache': url('export const revalidatePath=()=>{};'),
};
let routeSource=compile(await readFile('server/api/extension/import/route.ts','utf8'));
for(const [specifier,replacement] of Object.entries(routeDependencies))routeSource=routeSource.replaceAll(JSON.stringify(specifier),JSON.stringify(replacement));
const {GET:extensionGet,POST:extensionPost}=await import(url(routeSource));
function routeFixture() {
  const record={id:'lavadora',revision:3,name:'Manual',description:'Manual',brandId:'marca',category:'lavadoras',imageUrl:'',isActive:true,overallScore:8,metaTitle:'SEO',metaDescription:'SEO',specs:[],offers:[{id:'amazon',storeId:'amazon',externalId:'B012345678',url:'https://amzn.to/owner',price:100,available:true}],highlights:[{kind:'pro',text:'Manual'}]};
  const records={lavadora:record};const db=productDatabase(records);
  const collection=db.collection;
  db.collection=kind=>kind==='categories'?{where:(field,op,slug)=>({limit:()=>({get:async()=>({empty:!['lavadoras','notebooks'].includes(slug)})})}),get:async()=>({docs:[{id:'lavadoras',data:()=>({slug:'lavadoras',name:'Lavadoras'})}]})}:collection(kind);
  db.runTransaction=async run=>run({get:async()=>({data:()=>({})}),set:()=>{},update:()=>{}});
  globalThis.extensionRoute={db,persist:async(_db,_actor,source,collected,existing,category,image,mode,_targetStoreId,refreshAffiliate,_refreshSpecs,publishNew,activation)=>{
    const product=mergeImportedProduct(collected,existing,category,'marca',source==='magalu'?'magazine-luiza':source==='shopee'?'shopee':source==='amazon'?'amazon':'mercado-livre',image,mode,refreshAffiliate);
    if(publishNew && !existing)product.isActive=true;
    if(typeof activation==='boolean')product.isActive=activation;
    product.offers.find(offer=>offer.externalId===collected.externalId).externalId=collected.externalId;
    records[product.id]=product;return {product,created:!existing};
  }};
  return {record,records};
}
const sendExtension=body=>extensionPost({body});
test('price refresh bypasses exhausted import quota without consuming it and retains operation guards',async()=>{
  const {record}=routeFixture();
  let budget={windowAt:Date.now(),count:200,lastAt:0,lockUntil:0};
  globalThis.extensionRoute.db.runTransaction=async run=>run({get:async()=>({data:()=>budget}),set:(_ref,data)=>{budget=data;},update:(_ref,data)=>{Object.assign(budget,data);}});
  const body={capture:{...capture,source:'amazon',pageUrl:'https://www.amazon.com.br/dp/B012345678'},productId:record.id,batch:true,storeId:'amazon',offerUrl:'https://amzn.to/owner'};
  for(const mode of ['price','unavailable']) {
    budget.lastAt=0;
    const response=await sendExtension({...body,mode,capture:{...body.capture,price:mode==='unavailable'?null:105}});
    assert.equal(response.status,200);
    assert.equal(budget.count,200);
    assert.equal(budget.lockUntil,0);
  }
  assert.equal((await sendExtension({...body,mode:'price'})).status,429);
  budget.lastAt=0;budget.lockUntil=Date.now()+90000;
  assert.equal((await sendExtension({...body,mode:'price'})).status,429);
  budget.lockUntil=0;
  assert.equal((await sendExtension({...body,batch:false,mode:'full'})).status,429);
});
test('extension API links Mercado to an Amazon product, then recognizes and updates only its price',async()=>{
  const {record,records}=routeFixture();
  const added=await sendExtension({capture,mode:'offer',productId:'lavadora',affiliateUrl:'https://meli.la/owner'});
  assert.equal(added.status,200);assert.equal(records.lavadora.offers.length,2);assert.deepEqual(records.lavadora.offers[0],record.offers[0]);assert.equal(records.lavadora.name,'Manual');
  const identified=await extensionGet({urlInfo:new URL(`https://example.test/api/extension/import?${new URLSearchParams({source:'mercadolivre',pageUrl:capture.pageUrl})}`)});
  assert.equal((await identified.json()).product.id,'lavadora');
  const updated=await sendExtension({capture:{...capture,price:80},mode:'price',productId:'lavadora'});
  assert.equal(updated.status,200);assert.equal(records.lavadora.offers.find(offer=>offer.storeId==='mercado-livre').price,80);assert.equal(records.lavadora.offers.find(offer=>offer.storeId==='mercado-livre').url,'https://meli.la/owner');assert.equal(records.lavadora.name,'Manual');
});
test('extension API full refresh retains affiliate when blank and refuses wrong product targets',async()=>{
  const {records}=routeFixture();
  const amazon={...capture,source:'amazon',pageUrl:'https://www.amazon.com.br/dp/B012345678'};
  const full=await sendExtension({capture:amazon,mode:'full',productId:'lavadora',affiliateUrl:''});
  assert.equal(full.status,200);assert.equal(records.lavadora.name,capture.name);assert.equal(records.lavadora.offers[0].url,'https://amzn.to/owner');assert.equal(records.lavadora.isActive,true);assert.equal(records.lavadora.overallScore,8);
  assert.equal((await sendExtension({capture:amazon,mode:'offer',productId:'outro',affiliateUrl:'https://amzn.to/other'})).status,409);
  assert.equal((await sendExtension({capture,mode:'price',productId:'lavadora'})).status,400);
  assert.equal((await sendExtension({capture,mode:'offer',productId:'lavadora'})).status,400);
  assert.equal((await sendExtension({capture,mode:'offer',productId:'nao-existe',affiliateUrl:'https://meli.la/owner'})).status,404);
  assert.equal((await sendExtension({capture,mode:'unknown'})).status,400);
});


test('automatic suggestions recognize store title variations and reject different capacities and models', async()=>{
  const title='Micro-ondas Electrolux Branco 23L Efficient ME23S 127V';
  assert.ok(extensionProductSimilarity(title,'Electrolux Micro ondas ME23S Efficient Branco 23 litros 127 V')>0);
  assert.equal(extensionProductSimilarity(title,'Micro-ondas Electrolux Branco 23L Efficient ME23B 127V'),0);
  assert.equal(extensionProductSimilarity(title,'Micro-ondas Electrolux Branco 31L Efficient ME31S 127V'),0);
  assert.equal(extensionProductSimilarity(title,'Micro-ondas Electrolux Branco 23L Efficient ME23S 220V'),0);
  assert.equal(extensionProductSimilarity(title,'Samsung Galaxy A55 128 GB'),0);
  const records={same:{name:'Electrolux Micro ondas ME23S Efficient Branco 23 litros 127 V',category:'micro-ondas',offers:[]},other:{name:'Micro-ondas Electrolux Branco 31L Efficient ME31S 127V',category:'micro-ondas',offers:[]}};
  const suggestions=await suggestExtensionProducts(productDatabase(records),title);
  assert.deepEqual(suggestions.map(item=>item.id),['same']);
});
test('extension API provides automatic cross-store suggestions from the captured title',async()=>{
  const {records}=routeFixture();records.lavadora.name='Lavadora Electrolux 18 kg';
  const response=await extensionGet({urlInfo:new URL(`https://example.test/api/extension/import?${new URLSearchParams({source:'mercadolivre',pageUrl:capture.pageUrl,name:'Electrolux Lavadora 18kg Branca'})}`)});
  const data=await response.json();
  assert.equal(data.product,null);assert.equal(data.suggestions[0].id,'lavadora');
});


test('exact screenshot titles identify ME23B across stores despite Amazon description and missing Mercado voltage',async()=>{
  const amazon='Micro-ondas Electrolux 23L Branco Efficient com Descongelamento Assistido (ME23B) 127V';
  const mercado='Micro-ondas Electrolux Branco 23L Efficient ME23B';
  assert.ok(extensionProductSimilarity(amazon,mercado)>=0.9);
  assert.ok(extensionProductSimilarity(mercado,amazon)>=0.9);
  assert.equal(extensionProductSimilarity(amazon,mercado+' 220V'),0);
  assert.equal(extensionProductSimilarity(amazon,mercado.replace('ME23B','ME23S')),0);
  assert.equal(extensionProductSimilarity(amazon,mercado.replace('23L','31L')),0);
  const {records}=routeFixture();
  records.lavadora.name=mercado;records.lavadora.offers=[{storeId:'mercado-livre',externalId:'MLB19617679',url:'https://meli.la/owner',price:671.90}];
  const response=await extensionGet({urlInfo:new URL(`https://example.test/api/extension/import?${new URLSearchParams({source:'amazon',pageUrl:'https://www.amazon.com.br/dp/B0B8KWNK12',name:amazon})}`)});
  const data=await response.json();assert.equal(data.product,null);assert.equal(data.suggestions[0].id,'lavadora');assert.equal(data.automaticSuggestions,true);
});

test('manual search ranks copied titles, punctuation and Samsung short/complete models',async()=>{
  const db=productDatabase({tv:{name:'Samsung Smart TV 55" Crystal UHD 4K U8100F 2025',category:'televisores',offers:[]},other:{name:'Samsung Smart TV 50" Crystal UHD 4K U8100F 2025',category:'televisores',offers:[]}});
  for(const query of ['\'Samsung Smart TV 55" Crystal UHD 4K U8100F 2025\'', 'Samsung Smart TV 55 polegadas Crystal UHD 4K U8100F', 'Smart Tv Un55u8100fgxzd Crystal 55 4k Preto Samsung Bivolt']) {
    const results=await searchExtensionProducts(db,query);assert.equal(results[0]?.id,'tv',query);
    assert.ok(!results.some(product=>product.id==='other'),query);
  }
  assert.equal((await searchExtensionProducts(db,'U8100F')).length,2);
  assert.equal((await searchExtensionProducts(db,'geladeira Brastemp')).length,0);
  assert.equal(extensionProductSimilarity('Smart TV Samsung UN55U8100FGXZD Crystal 4K','Samsung Smart TV 55 polegadas U8000F Crystal 4K'),0);
});

test('indisponibilidade sem preço preserva afiliado, último preço e outras lojas',async()=>{
  const {record,records}=routeFixture();
  record.offers.push({id:'mercado',storeId:'mercado-livre',externalId:'MLB12345',url:'https://meli.la/owner',price:120,available:true});
  const unavailable={...capture,source:'amazon',pageUrl:'https://www.amazon.com.br/dp/B012345678',price:null};
  const result=await sendExtension({capture:unavailable,mode:'unavailable',productId:'lavadora'});
  assert.equal(result.status,200);
  assert.equal(records.lavadora.offers[0].available,false);
  assert.equal(records.lavadora.offers[0].url,'https://amzn.to/owner');
  assert.equal(records.lavadora.offers[0].price,100);
  assert.equal(records.lavadora.offers[1].available,true);
  assert.equal(records.lavadora.isActive,true);
  const invalid=await sendExtension({capture:unavailable,mode:'price',productId:'lavadora'});
  assert.notEqual(invalid.status,200);assert.equal(records.lavadora.offers[0].price,100);
  const restored=await sendExtension({capture:{...unavailable,price:105},mode:'price',productId:'lavadora'});
  assert.equal(restored.status,200);
  assert.equal(records.lavadora.offers[0].available,true);
});

test('offer action attaches a selected cross-store offer without replacing product fields',async()=>{
  const {record,records}=routeFixture();
  const result=await sendExtension({capture,mode:'offer',productId:'lavadora',affiliateUrl:'https://meli.la/owner'});
  assert.equal(result.status,200);
  assert.equal(records.lavadora.name,record.name);
  assert.equal(records.lavadora.description,record.description);
  assert.equal(records.lavadora.imageUrl,record.imageUrl);
  assert.deepEqual(records.lavadora.specs,record.specs);
  assert.deepEqual(records.lavadora.offers[0],record.offers[0]);
  assert.equal(records.lavadora.offers[1].url,'https://meli.la/owner');
  assert.equal(records.lavadora.offers[1].price,capture.price);
});

test('another advertisement cannot update or disable an existing same-store offer',async()=>{
  const {record,records}=routeFixture();
  record.offers.push({id:'ml',storeId:'mercado-livre',externalId:'MLB11111111',url:'https://meli.la/owner',price:90,available:true});
  const before=structuredClone(records.lavadora);
  assert.equal((await sendExtension({capture,mode:'price',productId:'lavadora'})).status,400);
  assert.equal((await sendExtension({capture:{...capture,price:null},mode:'unavailable',productId:'lavadora'})).status,400);
  assert.deepEqual(records.lavadora,before);
  const added=await sendExtension({capture,mode:'offer',productId:'lavadora',affiliateUrl:'https://meli.la/second'});
  assert.equal(added.status,200);
  assert.equal(records.lavadora.offers.length,3);
  assert.deepEqual(records.lavadora.offers.slice(0,2),before.offers);
});

test('product suggestions reject different system, processor, memory and edition of the same model',()=>{
  const ad='Notebook Positivo Master N2240 Core i3 1115G4 8GB DDR4 256GB SSD Tela 14 FHD Linux';
  assert.ok(extensionProductSimilarity(ad,'Notebook Positivo Master N2240 Core i3 1115G4 8GB 256GB SSD Linux')>0);
  assert.ok(extensionProductSimilarity(ad,'Notebook Positivo Master N2240 i3 1115G4 256GB')>0);
  assert.equal(extensionProductSimilarity(ad,'Notebook Positivo Master N2240 Core i3 1115G4 8GB DDR4 256GB SSD Tela 14 FHD Windows 11 Home'),0);
  assert.equal(extensionProductSimilarity(ad,'Notebook Positivo Master N2240 Core i5 1135G7 8GB 256GB SSD Linux'),0);
  assert.equal(extensionProductSimilarity(ad,'Notebook Positivo Master N2240 Core i3 1115G4 16GB 256GB SSD Linux'),0);
  assert.equal(extensionProductSimilarity(ad,'Notebook LG Gram 14Z90N Core i5 8GB RAM DDR4 SSD 256GB Tela 14'),0);
  assert.equal(extensionProductSimilarity('Samsung Galaxy S24 256GB Preto','Samsung Galaxy S24 Ultra 256GB Preto'),0);
  assert.ok(extensionProductSimilarity('Samsung Galaxy S24 Ultra 256GB','Smartphone Samsung Galaxy S24 Ultra 5G 256GB')>0);
});

test('product suggestions distinguish colors of the same model and handle legacy graphite spelling',()=>{
  const name='Smartphone Motorola Moto g35 5G 128GB 4GB RAM ';
  assert.equal(extensionProductSimilarity(name+'Grafite',name+'Verde'),0);
  assert.ok(extensionProductSimilarity(name+'Grafite',name+'Garfite')>0);
  assert.ok(extensionProductSimilarity(name,name+'Verde')>0);
});


test('batch queue includes fresh prices and every identified offer without a quantity limit',()=>{
  const now=Date.parse('2026-10-06T12:00:00Z');
  const offer={storeId:'amazon-custom',url:'https://amzn.to/saved',externalId:'B012345678',price:100,available:true};
  const product={id:'phone',name:'Phone',offers:[offer]};
  const queue=extensionPriceQueue([
    {...product,id:'old',offers:[{...offer,priceUpdatedAt:'2026-09-01T12:00:00Z'}]},
    product,
    {...product,id:'fresh',offers:[{...offer,priceUpdatedAt:'2026-10-06T10:00:00Z'}]},
    {...product,id:'short',offers:[{...offer,externalId:undefined}]},
    {...product,id:'other',offers:[{...offer,url:'https://evil.example/product'}]},
    {...product,id:'item',offers:[{...offer,storeId:'ml',url:'https://meli.la/saved',externalId:'item-MLB12345'}]}
  ],now);
  assert.deepEqual(queue.map(item=>item.productId),['phone','item','old','fresh']);
  assert.equal(queue[0].pageUrl,'https://www.amazon.com.br/dp/B012345678');
  assert.equal(queue[0].offerUrl,offer.url);
  assert.equal(queue[1].identity,'item-MLB12345');
  const many=Array.from({length:250},(_,index)=>({...product,id:`phone-${index}`,isActive:index%2===0,offers:[{...offer,priceUpdatedAt:'2026-10-06T10:00:00Z'},{...offer,storeId:'ml',externalId:'MLB12345',url:'https://meli.la/saved',available:false}]}));
  assert.equal(extensionPriceQueue(many,now).length,500);
  assert.equal(extensionPriceQueue([{...product,offers:[{...offer,priceUpdatedAt:'2026-10-04T12:00:00Z'}]}],now).length,1);
});
test('batch saves only the exact source, advertisement, store and unchanged affiliate snapshot',()=>{
  const offer={storeId:'amazon-custom',url:'https://amzn.to/saved',externalId:'B012345678'};
  const product={offers:[offer]};
  const input={mode:'price',storeId:offer.storeId,offerUrl:offer.url};
  validateExtensionBatchOffer(product,'amazon',offer.externalId,input);
  validateExtensionBatchOffer(product,'amazon',offer.externalId,{...input,mode:'unavailable'});
  for(const changes of [{storeId:'other'},{offerUrl:'https://amzn.to/changed'},{mode:'full'}]) {
    assert.throws(()=>validateExtensionBatchOffer(product,'amazon',offer.externalId,{...input,...changes}));
  }
  assert.throws(()=>validateExtensionBatchOffer(product,'amazon','B099999999',input));
  assert.throws(()=>validateExtensionBatchOffer(product,'mercadolivre',offer.externalId,input));
  assert.throws(()=>validateExtensionBatchOffer(null,'amazon',offer.externalId,input));
});

test('listing lookup distinguishes exact ads, cross-store suggestions, absence and conflicts',async()=>{
  const existing={name:'Ar Condicionado Midea Inverter 9000 BTU 220V',category:'ar-condicionado',offers:[{storeId:'amazon',url:'https://amzn.to/owner',externalId:'B012345678'}]};
  const db=productDatabase({midea:existing});
  const [exact]=await lookupExtensionListing(db,'amazon',[{pageUrl:'https://www.amazon.com.br/dp/B012345678',name:'Título diferente'}]);
  assert.equal(exact.product.id,'midea');assert.deepEqual(exact.suggestions,[]);
  const [suggestion,absent]=await lookupExtensionListing(db,'mercadolivre',[
    {pageUrl:'https://www.mercadolivre.com.br/p/MLB12345',name:'Ar Condicionado Midea Inverter 9.000 BTUs 220V'},
    {pageUrl:'https://www.mercadolivre.com.br/p/MLB54321',name:'Ar Condicionado Midea Inverter 12000 BTU 220V'}
  ]);
  assert.equal(suggestion.product,null);assert.equal(suggestion.suggestions[0].id,'midea');assert.deepEqual(absent.suggestions,[]);
  const [conflict]=await lookupExtensionListing(productDatabase({one:existing,two:existing}),'amazon',[{pageUrl:'https://www.amazon.com.br/dp/B012345678',name:existing.name}]);
  assert.equal(conflict.conflict,true);assert.equal(conflict.product,null);
  await assert.rejects(lookupExtensionListing(db,'amazon',[{pageUrl:'https://evil.example/dp/B012345678',name:'Invalid'}]));
});

test('sponsored tracking URLs provide suggestions without claiming an exact match',async()=>{
  const db=productDatabase({midea:{name:'Ar Condicionado Midea Inverter 9000 BTU 220V',category:'ar-condicionado',offers:[{storeId:'amazon',url:'https://amzn.to/owner',externalId:'B012345678'}]}});
  const [result]=await lookupExtensionListing(db,'mercadolivre',[{pageUrl:'https://click1.mercadolivre.com.br/mclics/clicks?tracking=123',name:'Ar Condicionado Midea Inverter 9000 BTU 220V'}]);
  assert.equal(result.product,null);assert.equal(result.suggestions[0].id,'midea');
});

test('similarity never suggests a different iPhone generation or edition',()=>{
 assert.equal(extensionProductSimilarity('Apple iPhone 16 128GB Preto','Apple iPhone 15 128GB Preto'),0);
 assert.equal(extensionProductSimilarity('Apple iPhone 16 128GB Preto','Apple iPhone 16e 128GB Preto'),0);
 assert.equal(extensionProductSimilarity('Apple iPhone 16 Pro 128GB Preto','Apple iPhone 16 Pro Max 128GB Preto'),0);
 assert.ok(extensionProductSimilarity('Apple iPhone 16 128 GB Preto','iPhone 16 Preto 128GB Apple')>0);
});
test('batch can address the second announcement from the same marketplace',()=>{
 const offers=[{id:'one',storeId:'amazon',url:'https://amzn.to/one',externalId:'B000000001'},{id:'two',storeId:'amazon',url:'https://amzn.to/two',externalId:'B000000002'}];
 validateExtensionBatchOffer({offers},'amazon','B000000002',{mode:'price',storeId:'amazon',offerUrl:offers[1].url});
 assert.throws(()=>validateExtensionBatchOffer({offers},'amazon','B000000002',{mode:'price',storeId:'amazon',offerUrl:offers[0].url}));
});

test('Shopee captures preserve affiliate, seller/item identity, Pix and technical facts',()=>{
 const shopee=validateProductCapture({...capture,source:'shopee',pageUrl:'https://shopee.com.br/product/528144318/58253377016',price:126.26,name:'Liquidificador Mondial'});
 const result=collectedFromProductCapture(shopee,'https://s.shopee.com.br/affiliate '+shopee.pageUrl);
 assert.equal(result.externalId,'SHP528144318-58253377016');assert.equal(result.buyUrl,'https://s.shopee.com.br/affiliate');assert.equal(result.price,126.26);assert.equal(result.priceCondition,'pix');
 assert.throws(()=>collectedFromProductCapture(shopee,'https://shopee.com.br/product/528144319/58253377016'));
 assert.throws(()=>validateProductCapture({...shopee,pageUrl:'https://s.shopee.com.br/affiliate'}));
});
test('Shopee import adds an offer to the selected cross-marketplace product and supports exact updates',async()=>{
 const {record,records}=routeFixture();
 const shopee={...capture,source:'shopee',pageUrl:'https://shopee.com.br/product/528144318/58253377016',price:126.26};
 const added=await sendExtension({capture:shopee,mode:'offer',productId:'lavadora',affiliateUrl:'https://s.shopee.com.br/affiliate'});
 assert.equal(added.status,200);assert.equal(records.lavadora.offers.length,2);assert.deepEqual(records.lavadora.offers[0],record.offers[0]);
 assert.equal(records.lavadora.offers[1].storeId,'shopee');assert.equal(records.lavadora.offers[1].externalId,'SHP528144318-58253377016');
 assert.equal((await sendExtension({capture:{...shopee,price:120},mode:'price',productId:'lavadora'})).status,200);
 assert.equal(records.lavadora.offers[1].url,'https://s.shopee.com.br/affiliate');assert.equal(records.lavadora.offers[1].price,120);
 const queue=extensionPriceQueue([records.lavadora]);
 const item=queue.find(item=>item.source==='shopee');assert.equal(item.pageUrl,shopee.pageUrl);assert.equal(item.identity,'SHP528144318-58253377016');
 validateExtensionBatchOffer(records.lavadora,'shopee',item.identity,{mode:'price',storeId:'shopee',offerUrl:item.offerUrl});
});

test('Mercado Livre accepts an item redirect within the saved catalog only',()=>{
 const name='Britânia BAS1295P Aspirador de Pó 2 em 1 1250W Preto';
 const product={name,offers:[{storeId:'ml',url:'https://meli.la/saved',externalId:'MLB25860033'}]};
 const input={mode:'price',storeId:'ml',offerUrl:'https://meli.la/saved',expectedIdentity:'MLB25860033',capture:{pageUrl:'https://www.mercadolivre.com.br/britania/p/MLB25860033?pdp_filters=item_id:MLB7607292884'}};
 assert.equal(validateExtensionBatchOffer(product,'mercadolivre','item-MLB7607292884',input,name).catalogRedirect,true);
 assert.throws(()=>validateExtensionBatchOffer(product,'mercadolivre','item-MLB7607292884',{...input,capture:{pageUrl:'https://www.mercadolivre.com.br/p/MLB99999999?pdp_filters=item_id:MLB7607292884'}},name));
 assert.throws(()=>validateExtensionBatchOffer(product,'mercadolivre','item-MLB7607292884',input,'Samsung Galaxy A55 128GB'));
});

test('batch updates price for a catalog redirect without disabling or duplicating the offer',async()=>{
 const {record,records}=routeFixture();
 const name='Britânia BAS1295P Aspirador de Pó 2 em 1 1250W Preto';
 record.name=name;
 record.offers=[{id:'ml-offer',storeId:'mercado-livre',externalId:'MLB25860033',url:'https://meli.la/saved',price:180,available:true}];
 const response=await sendExtension({mode:'price',batch:true,productId:record.id,storeId:'mercado-livre',offerUrl:'https://meli.la/saved',expectedIdentity:'MLB25860033',affiliateUrl:'https://meli.la/new',capture:{...capture,name,price:149,pageUrl:'https://www.mercadolivre.com.br/britania/p/MLB25860033?pdp_filters=item_id:MLB7607292884'}});
 assert.equal(response.status,200);
 assert.equal(records.lavadora.offers.length,1);
 assert.equal(records.lavadora.offers[0].price,149);
 assert.equal(records.lavadora.offers[0].available,true);
});

test('Philips TV URL keeps catalog and seller item distinct but accepts a same-catalog batch redirect',()=>{
 const name='Smart TV Philips 50 4K 50PUG7300 Comando de Voz Bluetooth';
 const pageUrl='https://www.mercadolivre.com.br/smart-tv-philips-50-4k-50pug7300-comando-de-voz-bluetooth/p/MLB57723340?pdp_filters=item_id:MLB4516658475';
 const identity=extensionProductIdentity(pageUrl,'mercadolivre');
 assert.equal(identity,'item-MLB4516658475');
 const product={name,offers:[{storeId:'ml',url:'https://meli.la/philips',externalId:'MLB57723340'}]};
 assert.equal(validateExtensionBatchOffer(product,'mercadolivre',identity,{mode:'price',storeId:'ml',offerUrl:'https://meli.la/philips',expectedIdentity:'MLB57723340',capture:{pageUrl}},name).catalogRedirect,true);
});

test('Amazon batch persists the new full affiliate URL and returns it to the extension',async()=>{
 const {record,records}=routeFixture();
 const old=record.offers[0].url;
 const affiliateUrl='https://www.amazon.com.br/dp/B012345678?tag=comparacel06-20&linkId=new';
 const response=await sendExtension({mode:'price',batch:true,productId:record.id,storeId:'amazon',offerUrl:old,expectedIdentity:'B012345678',affiliateUrl,capture:{...capture,source:'amazon',pageUrl:'https://www.amazon.com.br/dp/B012345678',price:105}});
 assert.equal(response.status,200);
 assert.equal(records.lavadora.offers[0].url,affiliateUrl);
 assert.equal((await response.json()).product.offers[0].url,affiliateUrl);
});

test('batch price update refreshes only the chosen fields and keeps the affiliate link',async()=>{
 const {record,records}=routeFixture();
 const persist=extensionRoute.persist;const calls=[];
 extensionRoute.persist=async(...args)=>{calls.push({image:args[6],refreshAffiliate:args[9],refreshSpecs:args[10],refreshImage:args[13]});return persist(...args);};
 const body={mode:'price',batch:true,productId:record.id,storeId:'amazon',offerUrl:record.offers[0].url,expectedIdentity:'B012345678',capture:{...capture,source:'amazon',pageUrl:'https://www.amazon.com.br/dp/B012345678',price:99}};
 const before={now:globalThis.catalogInvalidations||0,later:globalThis.deferredInvalidations||0};
 assert.equal((await sendExtension({...body,fields:{specs:false,image:false}})).status,200);
 // A batch price write must not clear the whole site cache on every offer.
 assert.equal(globalThis.catalogInvalidations||0,before.now);
 assert.equal(globalThis.deferredInvalidations,before.later+1);
 assert.deepEqual(calls[0],{image:'',refreshAffiliate:false,refreshSpecs:false,refreshImage:false});
 assert.equal(records.lavadora.offers[0].url,'https://amzn.to/owner');
 assert.equal(records.lavadora.offers[0].price,99);
 assert.equal((await sendExtension({...body,fields:{specs:true}})).status,200);
 assert.equal(calls[1].refreshSpecs,true);
 // Extensions that do not send a choice keep the previous behavior.
 assert.equal((await sendExtension(body)).status,200);
 assert.equal(calls[2].refreshSpecs,true);
});

test('batch price update replaces the image only when one was imported',()=>{
 const product={id:'p',name:'P',imageUrl:'https://old/img.png',specs:[],offers:[{id:'o',storeId:'amazon',externalId:'B012345678',url:'https://amzn.to/x',price:10,available:true}],highlights:[]};
 const collected={externalId:'B012345678',buyUrl:'https://www.amazon.com.br/dp/B012345678',price:9,name:'P',specs:[]};
 assert.equal(mergeImportedProduct(collected,product,'c','b','amazon','','price').imageUrl,'https://old/img.png');
 assert.equal(mergeImportedProduct(collected,product,'c','b','amazon','https://new/img.png','price').imageUrl,'https://old/img.png');
 assert.equal(mergeImportedProduct(collected,product,'c','b','amazon','https://new/img.png','price',false,false,true).imageUrl,'https://new/img.png');
});

test('Amazon batch refuses an old tracking tag before saving',async()=>{
 const {record,records}=routeFixture();
 const response=await sendExtension({mode:'price',batch:true,productId:record.id,storeId:'amazon',offerUrl:record.offers[0].url,expectedIdentity:'B012345678',affiliateUrl:'https://www.amazon.com.br/dp/B012345678?tag=comparacel-20',capture:{...capture,source:'amazon',pageUrl:'https://www.amazon.com.br/dp/B012345678',price:105}});
 assert.equal(response.status,400);
 assert.match((await response.json()).error,/comparacel06-20/);
 assert.equal(records.lavadora.offers[0].price,100);
});

test('Amazon references without tracking tags remain in the refresh queue while hidden',()=>{
 const product={id:'amazon-pending',name:'Produto Amazon',offers:[{id:'pending',storeId:'amazon',externalId:'B0HKTSBGK4',url:'https://www.amazon.com.br/dp/B0HKTSBGK4',price:1500,available:false}]};
 const queue=extensionPriceQueue([product]);
 assert.equal(queue.length,1);
 assert.equal(queue[0].identity,'B0HKTSBGK4');
 assert.equal(queue[0].offerUrl,product.offers[0].url);
 const restored=mergeImportedProduct({externalId:'B0HKTSBGK4',buyUrl:'https://www.amazon.com.br/dp/B0HKTSBGK4?tag=comparacel06-20&linkId=new',price:1400},product,'ar-condicionado','brand','amazon','','price',true);
 assert.equal(restored.offers.length,1);
 assert.equal(restored.offers[0].available,true);
 assert.match(restored.offers[0].url,/tag=comparacel06-20/);
});

test('extension API advertises batch affiliate refresh before the extension starts',async()=>{
 routeFixture();
 const response=await extensionGet({urlInfo:new URL('https://comparacel.com.br/api/extension/import?capabilities=1')});
 assert.equal(response.status,200);
 assert.deepEqual((await response.json()).capabilities,{batchAffiliateRefresh:true,batchFields:true,batchMinIntervalMs:1000,amazonAffiliateTag:'comparacel06-20'});
});

const magaluPage='https://www.magazinevoce.com.br/magazinecomparacel/geladeira-refrigerador-midea-frost-free-duplex-inox-394l-mdrt533evd462/p/240733300/ed/ref2/?seller_id=magazineluiza';
test('Magazine Voce captures preserve the complete storefront and seller URL',()=>{
 const parsed=validateProductCapture({...capture,source:'magalu',pageUrl:magaluPage});
 assert.equal(extensionProductIdentity(parsed.pageUrl,'magalu'),'MAG240733300');
 const collected=collectedFromProductCapture(parsed,magaluPage+' '+magaluPage);
 assert.equal(collected.buyUrl,magaluPage);
 assert.equal(collected.externalId,'MAG240733300');
 assert.throws(()=>validateProductCapture({...capture,source:'magalu',pageUrl:magaluPage.replace('magazinevoce.com.br','magazinevoce.com.br.evil.test')}));
});
test('Magazine Luiza offer is attached without overwriting other stores or editorial fields',async()=>{
 const {records}=routeFixture();
 const response=await sendExtension({mode:'offer',productId:'lavadora',affiliateUrl:magaluPage,capture:{...capture,source:'magalu',pageUrl:magaluPage,price:1999.9}});
 assert.equal(response.status,200);
 assert.equal(records.lavadora.offers.length,2);
 const offer=records.lavadora.offers.find(offer=>offer.storeId==='magazine-luiza');
 assert.equal(offer.url,magaluPage);assert.equal(offer.externalId,'MAG240733300');assert.equal(records.lavadora.name,'Manual');
 assert.equal(extensionPriceQueue([records.lavadora]).filter(item=>item.source==='magalu').length,1);
});
test('Magazine Luiza rejects a different affiliate storefront or product',async()=>{
 routeFixture();
 for(const affiliateUrl of [magaluPage.replace('/magazinecomparacel/','/magazineoutraconta/'),magaluPage.replace('240733300','240733301')]){
  const response=await sendExtension({mode:'offer',productId:'lavadora',affiliateUrl,capture:{...capture,source:'magalu',pageUrl:magaluPage,price:1999.9}});
  assert.equal(response.status,400);
 }
});

test('verified automatic refresh updates collected technical fields while keeping missing fields, editorial metadata and other stores',()=>{
 const original={id:'product',name:'Manual',description:'Editorial',revision:1,brandId:'samsung',category:'celulares',specs:[{slug:'peso',name:'Peso',group:'Manual',display:'100 g',value_text:'100 g',order:0,higherIsBetter:false},{slug:'garantia',name:'Garantia',group:'Manual',display:'12 meses',order:1}],offers:[{id:'old',storeId:'amazon',externalId:'B012345678',price:200,url:'https://www.amazon.com.br/dp/B012345678?tag=old-20'},{id:'other',storeId:'magalu',price:250,url:'https://example.test'}],metaTitle:'SEO manual'};
 const collected={externalId:'B012345678',buyUrl:'https://www.amazon.com.br/dp/B012345678?tag=comparacel06-20',price:180,specs:[{slug:'peso',name:'Peso',group:'Coletado',display:'110 g',value_text:'110 g',order:0,higherIsBetter:true},{slug:'altura',name:'Altura',group:'Coletado',display:'15 cm',order:1}]};
 const result=mergeImportedProduct(collected,original,'celulares','samsung','amazon','','offer',false,true);
 assert.equal(result.specs.find(s=>s.slug==='peso').display,'110 g');assert.equal(result.specs.find(s=>s.slug==='peso').higherIsBetter,false);assert.equal(result.specs.find(s=>s.slug==='peso').group,'Manual');
 assert.equal(result.specs.find(s=>s.slug==='garantia').display,'12 meses');assert.equal(result.specs.length,3);assert.equal(result.metaTitle,'SEO manual');assert.equal(result.name,'Manual');assert.equal(result.offers.find(o=>o.id==='other').price,250);
 assert.equal(mergeImportedProduct(collected,original,'celulares','samsung','amazon','','offer').specs[0].display,'100 g');
});


test('manual extension import publishes new products with valid offers immediately',async()=>{
 const {records}=routeFixture();
 const response=await sendExtension({capture,mode:'import',category:'lavadoras',affiliateUrl:'https://meli.la/new-published'});
 assert.equal(response.status,200);
 const result=await response.json();assert.equal(result.created,true);
 assert.equal(records[result.product.id].isActive,true);
 assert(records[result.product.id].offers.some(offer=>offer.available&&offer.price>0));
 assert.match(result.message,/publicado/);assert.match(result.message,/vitrine/);
});
test('manual import asks for confirmation when the title contradicts an existing category',async()=>{
 const {records}=routeFixture();
 const notebook={...capture,name:'Notebook Positivo Master N2240 Core i3 8GB 256GB Linux'};
 const rejected=await sendExtension({capture:notebook,mode:'import',category:'lavadoras',affiliateUrl:'https://meli.la/notebook'});
 assert.equal(rejected.status,409);
 const body=await rejected.json();assert.equal(body.code,'category-mismatch');assert.equal(body.expectedCategory,'notebooks');
 assert.equal(Object.keys(records).filter(id=>records[id].name===notebook.name).length,0,'Nothing is written before confirmation');
 const confirmed=await sendExtension({capture:notebook,mode:'import',category:'lavadoras',categoryConfirmed:true,affiliateUrl:'https://meli.la/notebook'});
 assert.equal(confirmed.status,200);
});
test('category detection combines the title with compatible catalog entries and refuses conflicts',()=>{
 assert.deepEqual(detectExtensionCategory('Notebook Core I3 11a Geração 8gb Ddr4 Ssd Nvme 128gb Tela 14',[]),{category:'notebooks',source:'title'});
 assert.deepEqual(detectExtensionCategory('Notebook Positivo Master N2240',[{category:'notebooks'}]),{category:'notebooks',source:'title-and-related'});
 assert.deepEqual(detectExtensionCategory('Positivo Master N2240 Core i3',[{category:'notebooks'},{category:'notebooks'}]),{category:'notebooks',source:'related'});
 assert.deepEqual(detectExtensionCategory('Notebook Positivo',[{category:'tablets'}]),{category:null,conflict:['notebooks','tablets']});
 assert.deepEqual(detectExtensionCategory('Positivo Master N2240',[{category:'notebooks'},{category:'tablets'}]),{category:null});
});
test('the extension chooses whether new and existing products are published',async()=>{
 const {records}=routeFixture();
 const hidden=await sendExtension({capture,mode:'import',category:'lavadoras',isActive:false,affiliateUrl:'https://meli.la/hidden'});
 assert.equal(hidden.status,200);const created=await hidden.json();
 assert.equal(created.created,true);assert.equal(records[created.product.id].isActive,false);
 const {record,records:existing}=routeFixture();record.isActive=false;
 const published=await sendExtension({capture,mode:'offer',productId:record.id,isActive:true,affiliateUrl:'https://meli.la/publish'});
 assert.equal(published.status,200);assert.equal(existing[record.id].isActive,true);
});
test('importing another offer never publishes an existing unpublished product',async()=>{
 const {record,records}=routeFixture();record.isActive=false;
 const response=await sendExtension({capture,mode:'import',productId:record.id,category:'lavadoras',affiliateUrl:'https://meli.la/keep-unpublished'});
 assert.equal(response.status,200);assert.equal((await response.json()).created,false);
 assert.equal(records[record.id].isActive,false);
});

test('extension edit links open the product on the management domain',()=>{
 const previous=process.env.ADMIN_MANAGEMENT_URL;delete process.env.ADMIN_MANAGEMENT_URL;
 try{assert.equal(extensionEditUrl('notebook-core-i3'),'https://gerencia.comparacel.com.br/painel/produtos/notebook-core-i3');
  process.env.ADMIN_MANAGEMENT_URL='http://localhost:8080/';assert.equal(extensionEditUrl('a b'),'http://localhost:8080/painel/produtos/a%20b');
  process.env.ADMIN_MANAGEMENT_URL='https://gerencia.comparacel.com.br/painel';assert.equal(extensionEditUrl('x'),'https://gerencia.comparacel.com.br/painel/produtos/x');}
 finally{if(previous===undefined)delete process.env.ADMIN_MANAGEMENT_URL;else process.env.ADMIN_MANAGEMENT_URL=previous;}
});

test('similarity rejects accessories, non-new units, plus editions and equal TB/GB capacities are recognized',()=>{
 const phone='Smartphone Samsung Galaxy S24 Ultra 256GB Preto';
 assert.equal(extensionProductSimilarity('Kit Capa + Película Samsung Galaxy S24 Ultra',phone),0);
 assert.equal(extensionProductSimilarity('Samsung Galaxy S24 Ultra 256GB Preto Recondicionado',phone),0);
 assert.equal(extensionProductSimilarity('Samsung Galaxy S24+ 256GB Preto','Samsung Galaxy S24 256GB Preto'),0);
 assert.ok(extensionProductSimilarity('Samsung Galaxy S24+ 256GB Preto','Smartphone Samsung Galaxy S24 Plus 256GB Preto')>0);
 assert.ok(extensionProductSimilarity('SSD Kingston NV2 1TB M.2','SSD Kingston NV2 1000GB M.2 NVMe')>0);
 assert.equal(extensionProductSimilarity('SSD Kingston NV2 1TB M.2','SSD Kingston NV2 2000GB M.2 NVMe'),0);
 assert.ok(extensionProductSimilarity('Capinha Galaxy S24 Ultra Silicone','Capa Galaxy S24 Ultra Silicone Preta')>0,'accessory products still match accessories');
});

test('generic words and shared measures never match products of another catalog brand',()=>{
 const product='Air Cooler Gamer Rise Mode Storm 8 Black, ARGB, AMD/Intel, 120mm, Preto - RM-ACST-ARGB-B';
 const brands=catalogBrands([{brandId:'rise-mode'},{brandId:'mach1'},{brandId:'redragon'},{brandId:'amd'},{brandId:'generico'}]);
 const context={product:'rise-mode',brands};
 for(const title of ['Air Cooler Mach1 Artic, Argb, Amd e Intel, 120mm, Preto - A40','Air Cooler Redragon Tyr Compatível Intel AMD Fan 120mm LED Vermelho Preto CC-9104R'])assert.equal(extensionProductSimilarity(title,product,context),0,title);
 assert.ok(extensionProductSimilarity('Air Cooler Rise Mode Storm 8 ARGB Preto 120mm',product,context)>0);
 assert.equal(extensionProductSimilarity('Air Cooler Rise Mode Storm 8 ARGB Preto 140mm',product,context),0,'different fan size');
 assert.ok(extensionProductSimilarity('Air Cooler Storm 8 Rise Mode compatível AMD Intel 120mm Preto',product,context)>0,'compatibility brands later in the title are ignored');
});

test('Amazon registration without price or link uses the API price and this site tag',async t=>{
 const {records}=routeFixture();const calls=[];t.after(()=>{delete globalThis.amazonNow;});
 globalThis.amazonNow=async(...args)=>{calls.push(args);return 1654.44;};
 const amazon={...capture,source:'amazon',condition:'standard',price:null,pageUrl:'https://www.amazon.com.br/dp/B0FXHPGH6Y'};
 const response=await sendExtension({capture:amazon,mode:'offer',productId:'lavadora',affiliateUrl:''});
 assert.equal(response.status,200);
 const offer=records.lavadora.offers.find(item=>item.externalId==='B0FXHPGH6Y');
 assert.deepEqual([offer.price,offer.url],[1654.44,'https://www.amazon.com.br/dp/B0FXHPGH6Y?tag=comparacel06-20']);
 await sendExtension({capture:{...amazon,price:90,pageUrl:'https://www.amazon.com.br/dp/B012345678'},mode:'price',productId:'lavadora'});
 assert.deepEqual(calls,[['B0FXHPGH6Y',null,null],['B012345678',90,10000]]);
 assert.equal(records.lavadora.offers.find(item=>item.externalId==='B012345678').url,'https://amzn.to/owner');
 const refused=await sendExtension({capture:{...capture,price:null},mode:'offer',productId:'lavadora',affiliateUrl:'https://meli.la/x'});
 assert.equal(refused.status,400);
});
test('extension API refuses a listing of another brand, even when the product was picked by hand',async()=>{
  const {records}=routeFixture();Object.assign(records.lavadora,{name:'Micro-ondas Philco 20l Branco Pmo23b 110v',brandId:'philco'});
  const send=name=>sendExtension({capture:{...capture,name,brand:'Midea'},mode:'offer',productId:'lavadora',affiliateUrl:'https://meli.la/owner'});
  const refused=await send('Micro-ondas 20L Branco MasterCook Midea 110V');
  assert.equal(refused.status,409);assert.match((await refused.json()).error,/marca: o produto é philco/);
  assert.equal(records.lavadora.offers.length,1);
});

test('extension gets the Shopee affiliate link from the official API for the collected listing',async()=>{
 const ask=page=>extensionGet({urlInfo:new URL('https://comparacel.com.br/api/extension/import?'+new URLSearchParams({shopeeAffiliate:page}))});
 const asked=[];globalThis.shopeeLink=async item=>{asked.push(item);return 'https://s.shopee.com.br/Abc';};
 const found=await ask('https://shopee.com.br/Fone-i.10.20?sp_atk=1');
 assert.equal(found.status,200);assert.deepEqual(await found.json(),{affiliateUrl:'https://s.shopee.com.br/Abc'});assert.deepEqual(asked,[{shopId:'10',itemId:'20'}]);
 globalThis.shopeeLink=async()=>null;assert.deepEqual(await (await ask('https://shopee.com.br/product/10/20')).json(),{affiliateUrl:null});
 globalThis.shopeeLink=async()=>{throw new Error('segredo');};
 const failed=await ask('https://shopee.com.br/product/10/20');assert.equal(failed.status,503);assert.doesNotMatch(await failed.text(),/segredo/);
 globalThis.shopeeLink=async()=>assert.fail('página inválida não consulta a API');
 assert.notEqual((await ask('https://www.amazon.com.br/dp/B012345678')).status,200);
});
