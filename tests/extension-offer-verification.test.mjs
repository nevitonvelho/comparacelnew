import test from 'node:test';
import assert from 'node:assert/strict';
import {loadModule} from './helpers/catalog-search-modules.mjs';
const {verifyExtensionOffer}=await loadModule('extension-offer-verification');
const capture={version:1,source:'mercadolivre',pageUrl:'https://produto.mercadolivre.com.br/MLB-123456789-cafeteira',name:'Cafeteira TRES Passione Preto 127V',brand:'TRES',specs:[{name:'Modelo',value:'Passione'}]};
const data={name:'Cafeteira Passione Preta 127V',categorySlug:'cafeteiras',isActive:true};
const db={doc:()=>({get:async()=>({id:'passione',data:()=>data})})};
const decision={status:'matched',product_id:'passione',creation_id:null,decision_id:'audit-id',score:90,score_type:'evidence_points',reasons:['Modelo, fabricante, cor e voltagem coincidem'],conflicts:[],unknown:[],method:'manufacturer_model',candidates:[],search:{configured:false,available:true}};
test('delegates matching to Laravel and sends canonical store identity plus model attributes',async()=>{
 const savedFetch=globalThis.fetch,env={...process.env};process.env.LARAVEL_BACKEND_URL='https://backend.test';process.env.LARAVEL_API_TOKEN='internal-server-token';
 globalThis.fetch=async(address,options)=>{
  assert.equal(String(address),'https://backend.test/api/v1/internal/catalog-match');
  const input=JSON.parse(options.body);assert.equal(input.purpose,'offer');assert.equal(input.target_product_id,'passione');assert.equal(input.capture.external_id,'item-MLB123456789');assert.equal(input.capture.source,'mercadolivre');assert.deepEqual(input.capture.specs,[{name:'Modelo',value:'Passione'}]);
  return Response.json(decision);
 };
 try{const result=await verifyExtensionOffer(db,'passione',capture);assert.equal(result.verified,true);assert.equal(result.score,90);assert.equal(result.decision.relation,'same');}
 finally{globalThis.fetch=savedFetch;for(const key of ['LARAVEL_BACKEND_URL','LARAVEL_API_TOKEN'])if(env[key]===undefined)delete process.env[key];else process.env[key]=env[key];}
});
test('pending and malformed responses never authorize an automatic offer; API outages do not fall back to title similarity',async()=>{
 const savedFetch=globalThis.fetch,env={...process.env};process.env.LARAVEL_BACKEND_URL='https://backend.test';process.env.LARAVEL_API_TOKEN='internal-server-token';
 try{
  globalThis.fetch=async()=>Response.json({...decision,status:'pending',product_id:null,unknown:['voltage']});assert.equal((await verifyExtensionOffer(db,'passione',capture)).verified,false);
  globalThis.fetch=async()=>Response.json({status:'matched',score:99});await assert.rejects(verifyExtensionOffer(db,'passione',capture));
  globalThis.fetch=async()=>new Response('',{status:503});await assert.rejects(verifyExtensionOffer(db,'passione',capture));
  await assert.rejects(verifyExtensionOffer(db,'passione',{...capture,source:'shopee'}),/Shopee/);
  await assert.rejects(verifyExtensionOffer({doc:()=>({get:async()=>({id:'passione',data:()=>({...data,isActive:false})})})},'passione',capture),/catálogo publicado/);
 }finally{globalThis.fetch=savedFetch;for(const key of ['LARAVEL_BACKEND_URL','LARAVEL_API_TOKEN'])if(env[key]===undefined)delete process.env[key];else process.env[key]=env[key];}
});
