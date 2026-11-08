import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import packaged from '@sparticuz/chromium';
packaged.setGraphicsMode=false;
const browser=await chromium.launch({args:packaged.args,executablePath:await packaged.executablePath(),headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 await page.route('http://localhost:3000/**',async route=>{const name=new URL(route.request().url()).pathname.slice(1)||'discovery.html';await route.fulfill({body:await readFile('extensions/comparacel-collector/'+name),contentType:name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html'});});
 await page.addInitScript(()=>{
  const timer=setTimeout.bind(window);window.setTimeout=(fn,ms,...args)=>timer(fn,ms<=15000?1:ms,...args);
  const data={site:'http://localhost:3000',key:'ccx_'+'a'.repeat(64)},tabs=new Map();let nextId=0;
  const title='Samsung Galaxy S25 256GB Preto';
  const products=[{id:'active-galaxy',name:title,category:'celulares',isActive:true,offers:[{id:'kabum',storeId:'kabum',url:'https://www.kabum.com.br/produto/123',price:300,available:true},{id:'wrong-amazon',storeId:'amazon',externalId:'B111111111',url:'https://www.amazon.com.br/dp/B111111111?tag=comparacel06-20',price:300,available:true},{id:'good-ml',storeId:'mercado-livre',externalId:'item-MLB12345678',url:'https://meli.la/existing',price:300,available:true}]},{id:'inactive-galaxy',name:title,category:'celulares',isActive:false,offers:[{id:'sold-amazon',storeId:'amazon',externalId:'B222222222',url:'https://www.amazon.com.br/dp/B222222222?tag=comparacel06-20',price:300,available:false}]}];
  globalThis.maintenanceTest={data,tabs,products,events:[],writes:[],checks:{}};
  globalThis.chrome={power:{requestKeepAwake:()=>{},releaseKeepAwake:()=>{}},storage:{onChanged:{addListener:()=>{}},local:{get:async keys=>Object.fromEntries(keys.map(k=>[k,structuredClone(data[k])])),set:async values=>Object.assign(data,structuredClone(values))}},permissions:{request:async()=>true},runtime:{getURL:name=>'http://localhost:3000/'+name},tabs:{getCurrent:async()=>({id:999}),create:async options=>{const tab={id:++nextId,url:options.url,status:'complete'};tabs.set(tab.id,tab);return tab;},get:async id=>tabs.get(id),remove:async id=>tabs.delete(id),reload:async()=>{},update:async(id,value)=>Object.assign(tabs.get(id),value)},scripting:{executeScript:async options=>{
   if(options.files)return [];
   const [action,args]=options.args,tab=tabs.get(options.target.tabId),current=target();
   const capture=()=>({version:1,source:tab.url.includes('amazon')?'amazon':tab.url.includes('kabum')?'kabum':'mercadolivre',pageUrl:tab.url,capturedAt:new Date().toISOString(),name:title,brand:'Samsung',price:250,condition:'standard',description:'',imageUrl:'',specs:[]});
   let value;
   if(action==='comparacelReadMaintenance'){maintenanceTest.events.push('audit:'+current.id);value={capture:capture(),itemCondition:'new'};}
   else if(action==='comparacelReadSearch'){maintenanceTest.events.push('search:'+current.id+':'+args[0]);value=[{marketplace:args[0],title,url:args[0]==='amazon'?'https://www.amazon.com.br/dp/B333333333':'https://produto.mercadolivre.com.br/MLB-99999999-produto',condition:'new',shipping:'domestic',price:250}];}
   else if(action==='comparacelReadProductTitle')value=title;
   else if(action==='collectProduct')value=capture();
   else if(action==='comparacelReadCondition')value='new';
   else if(action==='comparacelReadShippingOrigin')value='domestic';
   else if(action==='comprarJogoGetAmazonAffiliateLink')value=tab.url+'?tag=comparacel06-20';
   else if(action==='comprarJogoGetAffiliateLink')value='https://meli.la/replacement';
   else throw new Error('Unexpected action '+action);
   return [{result:{data:value}}];
  }}};
  globalThis.fetch=async(url,options={})=>{
   if(!options.body){if(String(url).includes('maintenanceProduct=')){maintenanceTest.refreshes=(maintenanceTest.refreshes||0)+1;return Response.json({product:products.find(p=>p.id===new URL(url,'http://localhost:3000').searchParams.get('maintenanceProduct'))});}if(String(url).includes('maintenance=1'))return Response.json({products});if(String(url).includes('/api/catalog'))return Response.json(products.filter(p=>p.isActive).map(p=>({id:p.id})));throw new Error('Unexpected GET '+url);}
   const input=JSON.parse(options.body),product=products.find(p=>p.id===input.productId);maintenanceTest.writes.push(input);
   if(input.mode==='maintenance-offer'){
    if(maintenanceTest.failAudit409Once){maintenanceTest.failAudit409Once=false;return Response.json({error:'A oferta foi alterada; recarregue a fila.'},{status:409});}
    const offer=product.offers.find(o=>o.id===input.offerId);const status=offer.id==='wrong-amazon'?'removed':offer.id==='sold-amazon'?'unavailable':'verified';
    if(status==='removed')product.offers=product.offers.filter(o=>o!==offer);else{offer.available=status==='verified';offer.price=250;}
    if(status==='verified'){maintenanceTest.checks[product.id] ||= [];maintenanceTest.checks[product.id].push(offer.id);}
    return Response.json({status,price:250,decisionId:'audit-'+offer.id});
   }
   if(input.mode==='verify-offer')return Response.json({verified:true,score:95,decision:{conflicts:[],missing:[],reasons:[]}});
   if(input.mode==='offer'){
    const offer={id:'new-'+input.capture.source,storeId:input.capture.source,url:input.affiliateUrl,price:250,available:true,externalId:input.capture.source==='amazon'?'B333333333':'item-MLB99999999'};product.offers.push(offer);maintenanceTest.events.push('save:'+product.id+':'+input.capture.source);maintenanceTest.checks[product.id] ||= [];maintenanceTest.checks[product.id].push(offer.id);return Response.json({product});
   }
   if(input.mode==='maintenance-finalize'){if(maintenanceTest.failFinalize>0){maintenanceTest.failFinalize--;return Response.json({error:'Falha temporária ao finalizar'},{status:503});}const reactivated=!product.isActive&&Boolean(maintenanceTest.checks[product.id]?.length);if(reactivated)product.isActive=true;return Response.json({reactivated,isActive:product.isActive,verifiedOffers:maintenanceTest.checks[product.id]?.length||0});}
   throw new Error('Unexpected POST '+input.mode);
  };
 });
 await page.goto('http://localhost:3000/discovery.html');await page.waitForFunction(()=>!running&&state.groups.length===2);
 assert.equal(await page.inputValue('#queue-scope'),'maintenance');
 await page.click('#general-start');await page.waitForFunction(()=>!running&&state.generalBatch&&state.generalBatch.cursor===state.generalBatch.ids.length);
 const result=await page.evaluate(()=>({products:maintenanceTest.products,events:maintenanceTest.events,writes:maintenanceTest.writes,batch:state.generalBatch}));
 assert.equal(result.batch.removed,1);assert.equal(result.batch.reactivated,1);
 assert.equal(result.products[0].offers.some(o=>o.id==='wrong-amazon'),false);
 assert.equal(result.products[0].offers.find(o=>o.id==='kabum').price,250);
 assert.equal(result.products[1].isActive,true);
 assert.equal(result.products[1].offers.filter(o=>o.available&&/amazon|meli/.test(o.url)).length,2);
 assert.deepEqual(result.events.filter(e=>e.startsWith('search:')),['search:active-galaxy:amazon','search:inactive-galaxy:mercado-livre','search:inactive-galaxy:amazon']);
 assert(result.events.indexOf('audit:active-galaxy')<result.events.indexOf('search:active-galaxy:amazon'));
 assert(result.writes.filter(w=>w.mode==='offer').every(w=>w.maintenance&&w.runId));
 assert.deepEqual(errors,[]);
 console.log('Maintenance browser flow passed: active/inactive catalogue, existing prices, incompatible removal, both missing affiliates and verified reactivation.');
 await page.evaluate(async()=>{
  const old=maintenanceTest.products[0];
  maintenanceTest.products.splice(0,maintenanceTest.products.length,{id:'stale-product',name:old.name,category:old.category,isActive:false,offers:[{id:'good-ml',storeId:'mercado-livre',externalId:'item-MLB12345678',url:'https://meli.la/existing',price:250,available:true},{id:'good-amazon',storeId:'amazon',externalId:'B333333333',url:'https://www.amazon.com.br/dp/B333333333?tag=comparacel06-20',price:250,available:true}]});
  maintenanceTest.checks={};maintenanceTest.failAudit409Once=true;maintenanceTest.failFinalize=3;
  state.generalBatch=null;reconcileCatalog(await queue());renderGroups();render();await save();
 });
 await page.click('#general-start');await page.waitForFunction(()=>!running&&state.generalBatch&&state.generalBatch.cursor===state.generalBatch.ids.length);
 const deferred=await page.evaluate(()=>({refreshes:maintenanceTest.refreshes,remainingFailures:maintenanceTest.failFinalize,active:maintenanceTest.products[0].isActive,batch:state.generalBatch}));
 assert.equal(deferred.refreshes,1);assert.equal(deferred.remainingFailures,0);assert.equal(deferred.active,true);assert.equal(deferred.batch.pass,2);assert.equal(deferred.batch.cursor,deferred.batch.ids.length);
 console.log('Continuous maintenance passed: stale offer refreshed, three temporary finalization errors deferred, automatic second pass completed without manual resume.');

 // Exercise actual readers, not only the automation mocks.
 const reader=await browser.newPage();await reader.route('https://www.kabum.com.br/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Cafeteira TRES Passione Preto 127V</h1><script type="application/ld+json">{"@type":"Product","name":"Cafeteira TRES Passione Preto 127V","brand":{"name":"TRES"},"offers":{"priceCurrency":"BRL","price":"250.00","availability":"https://schema.org/InStock","itemCondition":"https://schema.org/NewCondition"}}</script>'}));await reader.goto('https://www.kabum.com.br/produto/123');
 for(const file of ['discovery-core.js','collect.js','discovery-reader.js','maintenance-reader.js'])await reader.addScriptTag({content:await readFile('extensions/comparacel-collector/'+file,'utf8')});
 const capture=await reader.evaluate(()=>comparacelReadMaintenance());assert.equal(capture.capture.source,'kabum');assert.equal(capture.capture.price,250);assert.equal(capture.itemCondition,'new');
 console.log('KaBuM reader passed with explicit current price, stock and new condition.');
}finally{await browser.close();}
