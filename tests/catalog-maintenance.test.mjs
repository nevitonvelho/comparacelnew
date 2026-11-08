import test from 'node:test';
import assert from 'node:assert/strict';
import {loadModule} from './helpers/catalog-search-modules.mjs';
const {maintainExistingOffer,finalizeMaintenanceProduct,recordMaintenanceAddedOffer}=await loadModule('catalog-maintenance');
const productId='passione',runId='maintenance-run-1';
const capture=()=>({version:1,source:'amazon',pageUrl:'https://www.amazon.com.br/dp/B012345678',capturedAt:new Date().toISOString(),name:'Cafeteira TRES Passione Preta 127V',brand:'TRES',description:'',imageUrl:'',specs:[{name:'Modelo',value:'Passione'}],price:250,condition:'standard'});
function database(){
 const docs=new Map([['products/passione',{name:'Cafeteira TRES Passione Preta 127V',categorySlug:'cafeteiras',brandId:'tres',isActive:false,is_active:false,adminRevision:1,description:'Texto editorial',offers:[{id:'amazon-1',storeId:'amazon',external_id:'B012345678',url:'https://www.amazon.com.br/dp/B012345678?tag=comparacel06-20',priceCents:30000,price:300,is_available:true}]}],['adminImportSources/amazon-B012345678',{productId:'passione'}]]);
 let serial=0;
 const snapshot=path=>({id:path.split('/').at(-1),exists:docs.has(path),data:()=>structuredClone(docs.get(path))});
 const db={docs,doc:path=>({path,id:path.split('/').at(-1),get:async()=>snapshot(path)}),collection:name=>({doc:id=>db.doc(name+'/'+(id||'auto-'+(++serial)))}),runTransaction:async fn=>fn({get:async ref=>snapshot(ref.path),update:(ref,patch)=>docs.set(ref.path,{...docs.get(ref.path),...structuredClone(patch)}),set:(ref,value)=>docs.set(ref.path,structuredClone(value)),create:(ref,value)=>docs.set(ref.path,structuredClone(value)),delete:ref=>docs.delete(ref.path)})};
 return db;
}
const decision=(status='matched',conflicts=[])=>({status,product_id:status==='matched'?productId:null,creation_id:null,decision_id:'decision-audit',score:status==='matched'?95:0,score_type:'evidence_points',reasons:['Fabricante e modelo conferidos'],conflicts,unknown:[],method:'offer_brand_model',candidates:[],search:{configured:false,available:true}});
const input=(db,changes={})=>({runId,productId,offerId:'amazon-1',expectedUrl:db.docs.get('products/passione').offers[0]?.url||'https://www.amazon.com.br/dp/B012345678?tag=comparacel06-20',capture:capture(),itemCondition:'new',...changes});
async function fixture(fn,response=decision()){
 const fetch=globalThis.fetch,env={...process.env};process.env.LARAVEL_BACKEND_URL='https://backend.test';process.env.LARAVEL_API_TOKEN='internal-token';
 globalThis.fetch=async(_url,options)=>{assert.equal(JSON.parse(options.body).purpose,'audit');return Response.json(response);};
 try{await fn(database());}finally{globalThis.fetch=fetch;for(const key of ['LARAVEL_BACKEND_URL','LARAVEL_API_TOKEN'])if(env[key]===undefined)delete process.env[key];else process.env[key]=env[key];}
}
test('atualiza preço idempotentemente, preserva afiliado e reativa somente após verificação recente',async()=>fixture(async db=>{
 const request=input(db);const result=await maintainExistingOffer(db,{uid:'actor'},request);assert.equal(result.status,'verified');
 assert.equal(db.docs.get('products/passione').offers[0].priceCents,25000);assert.equal(db.docs.get('products/passione').isActive,false);assert.equal(db.docs.get('products/passione').description,'Texto editorial');
 await maintainExistingOffer(db,{uid:'actor'},request);
 assert.equal([...db.docs.keys()].filter(key=>key.startsWith('priceHistory/')).length,1);
 assert.equal((await finalizeMaintenanceProduct(db,{uid:'actor'},{productId,runId:'another-run'})).reactivated,false);
 assert.equal((await finalizeMaintenanceProduct(db,{uid:'actor'},{productId,runId})).reactivated,true);
 assert.equal((await finalizeMaintenanceProduct(db,{uid:'actor'},{productId,runId})).reactivated,false);
 assert.equal(db.docs.get('products/passione').offers[0].url,request.expectedUrl);
}));
test('remove somente incompatibilidade comprovada, arquiva e limpa mapeamento do próprio produto',async()=>fixture(async db=>{
 db.docs.get('products/passione').offers.push({id:'other',storeId:'kabum',url:'https://www.kabum.com.br/produto/123',priceCents:20000,is_available:true});
 assert.equal((await maintainExistingOffer(db,{uid:'actor'},input(db))).status,'removed');
 assert.deepEqual(db.docs.get('products/passione').offers.map(o=>o.id),['other']);assert.equal(db.docs.has('adminImportSources/amazon-B012345678'),false);
 const audit=[...db.docs.entries()].find(([key,value])=>key.startsWith('adminAudit/')&&value.action==='catalog.maintenance.removed')[1];
 assert.equal(audit.archivedOffer.id,'amazon-1');assert.equal(audit.reasons.conflicts[0],'Variante divergente: voltage');
 assert.equal((await finalizeMaintenanceProduct(db,{uid:'actor'},{productId,runId})).reactivated,false);
},decision('pending',['Variante divergente: voltage'])));
test('ambiguidade ou condição desconhecida preservam a oferta e não reativam',async()=>{
 await fixture(async db=>{assert.equal((await maintainExistingOffer(db,{uid:'actor'},input(db))).status,'pending');assert.equal(db.docs.get('products/passione').offers[0].priceCents,30000);assert.equal((await finalizeMaintenanceProduct(db,{uid:'actor'},{productId,runId})).reactivated,false);},decision('pending'));
 await fixture(async db=>{assert.equal((await maintainExistingOffer(db,{uid:'actor'},input(db,{itemCondition:'unknown'}))).status,'pending');assert.equal(db.docs.get('products/passione').offers.length,1);});
});
test('indisponibilidade confirmada oculta a oferta e mantém histórico e vínculo',async()=>fixture(async db=>{
 assert.equal((await maintainExistingOffer(db,{uid:'actor'},input(db,{capture:{...capture(),price:null}}))).status,'unavailable');
 const offer=db.docs.get('products/passione').offers[0];assert.equal(offer.is_available,false);assert.equal(offer.priceCents,30000);assert.equal(db.docs.has('adminImportSources/amazon-B012345678'),true);
 assert.equal((await finalizeMaintenanceProduct(db,{uid:'actor'},{productId,runId})).reactivated,false);
}));
test('anúncio redirecionado não transfere preço para o afiliado antigo',async()=>fixture(async db=>{
 assert.equal((await maintainExistingOffer(db,{uid:'actor'},input(db,{capture:{...capture(),pageUrl:'https://www.amazon.com.br/dp/B999999999'}}))).status,'pending');
 assert.equal(db.docs.get('products/passione').offers[0].priceCents,30000);
}));
test('oferta substituta recém-salva pode reativar; alteração de URL invalida a evidência',async()=>fixture(async db=>{
 db.docs.get('products/passione').offers[0].priceCents=25000;
 await recordMaintenanceAddedOffer(db,productId,runId,capture(),'decision-new');
 db.docs.get('products/passione').offers[0].url='https://www.amazon.com.br/dp/B999999999?tag=comparacel06-20';
 assert.equal((await finalizeMaintenanceProduct(db,{uid:'actor'},{productId,runId})).reactivated,false);
}));

test('mapeamento duplicado exige revisão e não prova incompatibilidade física',async()=>fixture(async db=>{assert.equal((await maintainExistingOffer(db,{uid:'actor'},input(db))).status,'pending');assert.equal(db.docs.get('products/passione').offers.length,1);},decision('pending',['Anúncio já vinculado a outra ficha'])));

test('ofertas antigas com ID numérico podem ser auditadas e finalizar sem erro',async()=>fixture(async db=>{
 db.docs.get('products/passione').offers[0].id=580;
 const request=input(db,{offerId:'580'});
 assert.equal((await maintainExistingOffer(db,{uid:'actor'},request)).status,'verified');
 assert.equal((await finalizeMaintenanceProduct(db,{uid:'actor'},{productId,runId})).reactivated,true);
 await recordMaintenanceAddedOffer(db,productId,runId,capture(),'decision-new');
 assert.equal((await finalizeMaintenanceProduct(db,{uid:'actor'},{productId,runId})).pendingOffers,0);
}));
