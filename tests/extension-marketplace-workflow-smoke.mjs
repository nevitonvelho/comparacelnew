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
  const data=JSON.parse(localStorage.getItem('marketplace-test-state')||'null')||{site:'http://localhost:3000',key:'ccx_'+'a'.repeat(64)},tabs=new Map();let nextId=0;
  const title='Samsung Galaxy S25 256GB Preto';
  const products=[{id:'active-galaxy',name:title,category:'celulares',isActive:true,offers:[{id:'kabum',storeId:'kabum',url:'https://www.kabum.com.br/produto/123',price:300,available:true},{id:'wrong-amazon',storeId:'amazon',externalId:'B111111111',url:'https://www.amazon.com.br/dp/B111111111?tag=comparacel06-20',price:300,available:true},{id:'good-ml',storeId:'mercado-livre',externalId:'item-MLB12345678',url:'https://meli.la/existing',price:300,available:true},{id:'good-magalu',storeId:'magazine-luiza',externalId:'MAG240733300',url:'https://www.magazinevoce.com.br/magazinecomparacel/galaxy/p/240733300/te/smrt/?seller_id=magazineluiza',price:300,available:true}]},{id:'inactive-galaxy',name:title,category:'celulares',isActive:false,offers:[{id:'sold-amazon',storeId:'amazon',externalId:'B222222222',url:'https://www.amazon.com.br/dp/B222222222?tag=comparacel06-20',price:300,available:false}]}];
  globalThis.maintenanceTest={data,tabs,products,events:[],writes:[],checks:{}};
  globalThis.chrome={power:{requestKeepAwake:()=>{},releaseKeepAwake:()=>{}},storage:{onChanged:{addListener:()=>{}},local:{get:async keys=>Object.fromEntries(keys.map(k=>[k,structuredClone(data[k])])),set:async values=>{Object.assign(data,structuredClone(values));localStorage.setItem('marketplace-test-state',JSON.stringify(data));}}},permissions:{request:async()=>true},runtime:{getURL:name=>'http://localhost:3000/'+name},tabs:{getCurrent:async()=>({id:999}),create:async options=>{const tab={id:++nextId,url:options.url,status:'complete'};tabs.set(tab.id,tab);return tab;},get:async id=>tabs.get(id),remove:async id=>tabs.delete(id),reload:async()=>{},update:async(id,value)=>Object.assign(tabs.get(id),value)},scripting:{executeScript:async options=>{
   if(options.files)return [];
   const [action,args]=options.args,tab=tabs.get(options.target.tabId),current=target();
   const capture=()=>({version:1,source:tab.url.includes('magazine')?'magalu':tab.url.includes('amazon')?'amazon':tab.url.includes('kabum')?'kabum':'mercadolivre',pageUrl:tab.url,capturedAt:new Date().toISOString(),name:title,brand:'Samsung',price:250,condition:'standard',description:'',imageUrl:'',specs:[]});
   let value;
   if(action==='comparacelReadMaintenance'){maintenanceTest.events.push('audit:'+current.id);value={capture:capture(),itemCondition:'new'};}
   else if(action==='comparacelReadSearch'){maintenanceTest.events.push('search:'+current.id+':'+args[0]);value=[{marketplace:args[0],title,url:args[0]==='magalu'?'https://www.magazinevoce.com.br/magazinecomparacel/galaxy/p/240733300/te/smrt/?seller_id=magazineluiza':args[0]==='amazon'?'https://www.amazon.com.br/dp/B333333333':'https://produto.mercadolivre.com.br/MLB-99999999-produto',condition:'new',shipping:'domestic',price:250}];}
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
    const offer={id:'new-'+input.capture.source,storeId:input.capture.source,url:input.affiliateUrl,price:250,available:true,externalId:input.capture.source==='magalu'?'MAG240733300':input.capture.source==='amazon'?'B333333333':'item-MLB99999999'};product.offers.push(offer);maintenanceTest.events.push('save:'+product.id+':'+input.capture.source);maintenanceTest.checks[product.id] ||= [];maintenanceTest.checks[product.id].push(offer.id);return Response.json({product});
   }
   if(input.mode==='maintenance-finalize'){if(maintenanceTest.failFinalize>0){maintenanceTest.failFinalize--;return Response.json({error:'Falha temporária ao finalizar'},{status:503});}const reactivated=!product.isActive&&Boolean(maintenanceTest.checks[product.id]?.length);if(reactivated)product.isActive=true;return Response.json({reactivated,isActive:product.isActive,verifiedOffers:maintenanceTest.checks[product.id]?.length||0});}
   throw new Error('Unexpected POST '+input.mode);
  };
 });
 await page.goto('http://localhost:3000/discovery.html');
 await page.waitForFunction(()=>!running&&state.groups.length===2);
 const original=await page.evaluate(()=>structuredClone(maintenanceTest.products));
 await page.selectOption('#marketplace-scope','amazon');
 await page.waitForFunction(()=>!running&&state.marketplaceSelection==='amazon');
 await page.click('#general-start');
 await page.waitForFunction(()=>!running&&state.generalBatch&&state.generalBatch.cursor===state.generalBatch.ids.length);
 const amazon=await page.evaluate(()=>({products:maintenanceTest.products,events:maintenanceTest.events,writes:maintenanceTest.writes,batch:state.generalBatch}));
 assert(amazon.writes.filter(w=>w.mode==='maintenance-offer').every(w=>w.offerId.includes('amazon')));
 assert(amazon.writes.filter(w=>w.mode==='offer').every(w=>w.capture.source==='amazon'));
 assert.deepEqual(amazon.products[0].offers.find(o=>o.id==='kabum'),original[0].offers.find(o=>o.id==='kabum'));
 assert.deepEqual(amazon.products[0].offers.find(o=>o.id==='good-ml'),original[0].offers.find(o=>o.id==='good-ml'));
 assert.deepEqual(amazon.products[0].offers.find(o=>o.id==='good-magalu'),original[0].offers.find(o=>o.id==='good-magalu'));
 assert(amazon.events.filter(e=>e.startsWith('search:')).every(e=>e.endsWith(':amazon')));
 assert.equal(amazon.batch.marketplaceSelection,'amazon');
 const offset=amazon.writes.length;
 await page.selectOption('#marketplace-scope','magalu');
 await page.waitForFunction(()=>!running&&state.marketplaceSelection==='magalu');
 assert.equal(await page.evaluate(()=>state.generalBatch),null);
 await page.click('#general-start');
 await page.waitForFunction(()=>!running&&state.generalBatch&&state.generalBatch.cursor===state.generalBatch.ids.length);
 const magalu=await page.evaluate(offset=>({products:maintenanceTest.products,writes:maintenanceTest.writes.slice(offset),batch:state.generalBatch}),offset);
 assert(magalu.writes.filter(w=>w.mode==='maintenance-offer').every(w=>w.offerId.includes('magalu')),JSON.stringify(magalu.writes));
 assert(magalu.writes.filter(w=>w.mode==='offer').every(w=>w.capture.source==='magalu'));
 assert.equal(magalu.products[1].offers.filter(o=>o.storeId==='magalu').length,1);
 assert.deepEqual(magalu.products[0].offers.filter(o=>/amazon|ml|kabum/.test(o.id)),amazon.products[0].offers.filter(o=>/amazon|ml|kabum/.test(o.id)));
 assert.equal(magalu.batch.completion['inactive-galaxy'].complete,true);
 await page.selectOption('#marketplace-scope','amazon');
 await page.waitForFunction(()=>!running&&state.marketplaceSelection==='amazon');
 assert.equal(await page.evaluate(()=>state.generalBatch.runId),amazon.batch.runId);
 assert.equal(await page.evaluate(()=>state.generalBatch.cursor),amazon.batch.cursor);
 await page.selectOption('#queue-scope','prices');
 await page.waitForFunction(()=>!running);
 await page.evaluate(()=>{maintenanceTest.events=[];maintenanceTest.writes=[];});
 await page.click('#general-start');
 await page.waitForFunction(()=>!running&&state.generalBatch&&state.generalBatch.cursor===state.generalBatch.ids.length);
 const prices=await page.evaluate(()=>({events:maintenanceTest.events,writes:maintenanceTest.writes,batch:state.generalBatch}));
 assert.equal(prices.events.filter(e=>e.startsWith('search:')).length,0);
 assert(prices.writes.some(w=>w.mode==='maintenance-offer'));
 assert.equal(prices.writes.filter(w=>w.mode==='offer').length,0);
 assert(prices.writes.filter(w=>w.mode==='maintenance-offer').every(w=>w.offerId.includes('amazon')));
 await page.selectOption('#queue-scope','missing');await page.waitForFunction(()=>!running);
 assert.equal(await page.evaluate(()=>eligibleQueue().length),0);
 await page.selectOption('#marketplace-scope','shopee');await page.waitForFunction(()=>!running);
 assert.equal(await page.inputValue('#queue-scope'),'missing');
 assert.equal(await page.evaluate(()=>priceOnlyMarketplace()),false);
 assert.equal(await page.evaluate(()=>eligibleQueue().length),2);
 assert.equal(await page.locator('#queue-scope option[value="maintenance"]').isDisabled(),false);
 await page.selectOption('#marketplace-scope','amazon');await page.waitForFunction(()=>!running);
 await page.selectOption('#queue-scope','prices');await page.waitForFunction(()=>!running);
 assert.equal(await page.evaluate(()=>state.generalBatch.runId),prices.batch.runId);
 await page.reload();await page.waitForFunction(()=>!running&&state.marketplaceSelection==='amazon'&&state.groups.length===2);
 assert.equal(await page.inputValue('#queue-scope'),'prices');
 assert.equal(await page.evaluate(()=>state.generalBatch.runId),prices.batch.runId);
 assert.equal(await page.evaluate(()=>state.generalBatch.cursor),prices.batch.cursor);
 assert.deepEqual(errors,[]);
 console.log('Store isolation passed: Amazon-only audit/search, other offers unchanged, Magalu existing/new offers, saved per-store progress, prices-only without searches and missing-only excludes completed products.');
 await page.screenshot({path:'/tmp/extension-marketplace-workflow.png',fullPage:true});
}finally{await browser.close();}
