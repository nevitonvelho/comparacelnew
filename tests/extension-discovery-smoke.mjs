// Test discovery without store requests or production writes.
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import packaged from '@sparticuz/chromium';
packaged.setGraphicsMode=false;
const browser=await chromium.launch({args:packaged.args,executablePath:await packaged.executablePath(),headless:true});
const root='extensions/comparacel-collector/';
try {
 const page=await browser.newPage({viewport:{width:1440,height:1100}});
 page.setDefaultTimeout(15000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://localhost:3000/**',async route=>{
  const name=new URL(route.request().url()).pathname.slice(1) || 'discovery.html';
  const body=await readFile(root+name);
  await route.fulfill({contentType:name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html',body});
 });
 await page.addInitScript(()=>{
  const timer=setTimeout.bind(window);window.setTimeout=(fn,ms,...args)=>timer(fn,ms<=5000?1:ms,...args);
  const tabs=new Map();const storageListeners=[];let nextId=0;
  const product={id:'galaxy-s25',name:'Samsung Galaxy S25 256GB Preto 5G HDR10 HDMI USB Dolby Audio Wi-Fi',category:'celulares',offers:[{id:'old',storeId:'amazon',externalId:'B000000001',url:'https://www.amazon.com.br/dp/B000000001?tag=old-20',price:3000}]};
  const data={site:'http://localhost:3000',key:'ccx_'+'a'.repeat(64),...JSON.parse(localStorage.getItem('teststorage') || '{}')};
  globalThis.discoveryTest={data,posts:[],events:[],affiliateUrls:[],tabs,searchUrls:[],magaluFailed:false};
  globalThis.chrome={storage:{onChanged:{addListener:fn=>storageListeners.push(fn)},local:{get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(k=>[k,structuredClone(data[k])])),set:async values=>{Object.assign(data,structuredClone(values));for(const listener of storageListeners)listener(Object.fromEntries(Object.entries(values).map(([k,v])=>[k,{newValue:structuredClone(v)}])),'local');localStorage.setItem("teststorage",JSON.stringify(data));}}},permissions:{request:async()=>true},runtime:{getURL:name=>'http://localhost:3000/'+name},tabs:{query:async()=>[],create:async options=>{const tab={id:++nextId,url:options.url,status:'complete'};tabs.set(tab.id,tab);return tab;},get:async id=>tabs.get(id),remove:async id=>{discoveryTest.events.push('close:'+tabs.get(id)?.url);return tabs.delete(id);},reload:async id=>{discoveryTest.reloads=(discoveryTest.reloads||0)+1;tabs.get(id).status='complete';},update:async(id,options)=>Object.assign(tabs.get(id),options)},scripting:{executeScript:async options=>{
   if(options.files)return [];
   const [action,args]=options.args;const tab=tabs.get(options.target.tabId);
   if(action==='comparacelReadSearch'){
    const marketplace=args[0];if(marketplace==='magalu'&&discoveryTest.magaluCaptcha)return [{result:{error:'Conclua a verificação ou login da loja e continue.'}}];discoveryTest.events.push('search:'+marketplace);discoveryTest.searchUrls.push(tab.url);if(marketplace==='magalu' && !discoveryTest.magaluFailed){discoveryTest.magaluFailed=true;return [{result:{error:'A página da Magazine Luiza retornou erro 500.',code:'STORE_SERVER_ERROR'}}];}const amazon=marketplace==='amazon',magalu=marketplace==='magalu';
    return [{result:{data:[...Array(6)].map((_,i)=>({marketplace,title:'Samsung Galaxy S25 256GB Preto',url:magalu?`https://www.magazinevoce.com.br/magazinecomparacel/galaxy/p/24073330${i}/te/s25/?seller_id=magazineluiza`:amazon?`https://www.amazon.com.br/dp/B00000000${i+1}`:`https://produto.mercadolivre.com.br/MLB-${12345678+i}-galaxy`,condition:discoveryTest.rejectUsed&&i===0?'used':'new',price:discoveryTest.rejectUsed&&i===0?1:amazon&&i===1?1000:3000+i*10,sales:100-i,shipping:'domestic'})).concat([{marketplace,title:'Samsung Galaxy S24 128GB Azul',url:amazon?'https://www.amazon.com.br/dp/B999999999':'https://produto.mercadolivre.com.br/MLB-99999999-outro',price:1000,sales:900,shipping:'domestic'}])}}];
   }
   if(action==='comparacelReadProductTitle')return [{result:{data:'Samsung Galaxy S25 256GB Preto'}}];
   if(action==='collectProduct')return [{result:{data:{version:1,source:tab.url.includes('magazinevoce')?'magalu':tab.url.includes('amazon')?'amazon':'mercadolivre',pageUrl:tab.url,capturedAt:new Date().toISOString(),name:'Samsung Galaxy S25 256GB Preto',brand:'Samsung',price:discoveryTest.livePrice||2990,condition:'standard',description:'',imageUrl:'',specs:[]}}}];
   if(action==='comparacelReadCondition')return [{result:{data:'new'}}];
   if(action==='comparacelReadShippingOrigin')return [{result:{data:discoveryTest.unknownShipping?'unknown':'domestic'}}];
   if(action==='comprarJogoGetAmazonAffiliateLink'){discoveryTest.affiliateUrls.push(tab.url);if(discoveryTest.repriceOnAmazon)discoveryTest.livePrice=2690;}
   if(action==='comprarJogoGetAmazonAffiliateLink')return [{result:{data:args[0]+'?tag=comparacel06-20'}}];
   if(action==='comprarJogoGetAffiliateLink'&&discoveryTest.failAffiliateOnce){discoveryTest.failAffiliateOnce=false;return [{result:{error:'Falha temporária no afiliado'}}];}
   if(action==='comprarJogoGetAffiliateLink')return [{result:{data:'https://meli.la/new'+options.target.tabId}}];
   throw new Error('Unexpected action '+action);
  }}};
  window.fetch=async (_url,options)=>{
   if(options.method==='GET' && String(_url).endsWith('/api/catalog'))return new Response(JSON.stringify([product,...['bulk-one','bulk-two'].map(id=>({...product,id}))]));
   if(options.method==='GET' && String(_url).includes('?discovery=1') && discoveryTest.singleQueueFixture){
    const two=[{storeId:'amazon',url:'https://www.amazon.com.br/dp/B000000001?tag=comparacel06-20'},{storeId:'mercado-livre',url:'https://meli.la/existing'}];
    return new Response(JSON.stringify({products:[{...product,offers:two},{...product,id:'bulk-one',offers:[{storeId:'kabum',url:'https://www.kabum.com.br/produto/123'}]},{...product,id:'bulk-two',offers:[...two,{storeId:'magalu',url:'https://www.magazinevoce.com.br/magazinecomparacel/galaxy/p/240733301/te/s25/'}]}]}));
   }
   if(options.method==='GET' && String(_url).includes('?discovery=1') && discoveryTest.onlyMissing){
    const offers=[{storeId:'amazon',externalId:'B000000001',url:'https://www.amazon.com.br/dp/B000000001?tag=comparacel06-20'},{storeId:'mercado-livre',externalId:'item-12345678',url:'https://meli.la/existing'}];
    if(discoveryTest.allComplete)offers.push({storeId:'magalu',externalId:'MAG240733301',url:'https://www.magazinevoce.com.br/magazinecomparacel/galaxy/p/240733301/te/s25/'});
    return new Response(JSON.stringify({products:[{...product,offers}]}));
   }
   if(options.method==='GET')return new Response(JSON.stringify(String(_url).includes('?discovery=1')?{products:[product,{...product,id:'bulk-one',offers:[{storeId:'kabum',url:'https://www.kabum.com.br/produto/123'}]},{...product,id:'bulk-two',offers:[{storeId:'kabum',url:'https://www.kabum.com.br/produto/124'}]},{...product,id:'draft-adapter',name:'Adaptador Apple Mini DisplayPort'}]}:{categories:[{id:'celulares',name:'Celulares'}]}));
   const body=JSON.parse(options.body);if(body.automatic&&discoveryTest.failSave)return new Response(JSON.stringify({error:'Falha ao confirmar a gravação da oferta'}),{status:409});if(body.mode==='verify-offer')return new Response(JSON.stringify({verified:!body.capture.pageUrl.includes('B000000002'),searchAvailable:true,decision:{relation:body.capture.pageUrl.includes('B000000002')?'similar':'same',conflicts:[],missing:[],reasons:[]}}));discoveryTest.events.push('save:'+body.capture.source);discoveryTest.posts.push(body);return new Response(JSON.stringify({message:'Oferta salva'}));
  };
 });
 await page.goto('http://localhost:3000/discovery.html');
 assert.equal(await page.locator('#manual-mode').evaluate(node=>node.open),false,'automatic screen never opens manual review by default');
 await page.locator('#manual-mode').evaluate(node=>{node.open=true;});
 await page.click('#load');await page.waitForFunction(()=>!running&&state.groups.length===3);assert.equal(await page.locator('#target option[value="draft-adapter"]').count(),0,'excluded drafts never enter discovery');await page.selectOption('#target','galaxy-s25');await page.click('#search');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Busca concluída'));
 assert.equal(await page.locator('.offer').count(),6,'known Amazon offer and incompatible variants are excluded');
 assert.equal(await page.locator('.offer>input:checked').count(),6);
 assert.deepEqual(await page.evaluate(()=>state.searchStats.amazon),{total:7,existing:1,different:1,international:0,available:5});
 // A fourth restored candidate cannot exceed the selection limit.
 await page.evaluate(()=>{state.candidates.push({...state.candidates[0],url:'https://produto.mercadolivre.com.br/MLB-99000001-extra',selected:false});render();});
 await page.locator('.offer>input:not(:checked)').first().click();
 assert.equal(await page.locator('.offer>input:checked').count(),6);
 await page.evaluate(()=>{state.candidates.pop();render();});
 await page.evaluate(()=>{discoveryTest.repriceOnAmazon=true;});
 await page.click('#prepare');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Leitura concluída'));
 assert.equal(await page.locator('#import').isDisabled(),true,'model review is mandatory');
 for(const input of await page.locator('[data-confirm="model"]').all())await input.check();
 assert.equal(await page.locator('#import').isEnabled(),true);
 await mkdir('/tmp/comparacel-extension-preview',{recursive:true});
 await page.screenshot({path:'/tmp/comparacel-extension-preview/discovery.png',fullPage:true});
 await page.click('#import');
 try{await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Importação concluída'));}catch(error){console.log(await page.locator('#status').textContent());throw error;}
 const magaluSearches=await page.evaluate(()=>discoveryTest.searchUrls.filter(url=>url.includes('magazinevoce')));
 const expectedTitle='Samsung Galaxy S25 256GB Preto 5G HDR10 HDMI USB Dolby Audio Wi-Fi';
 assert.equal(magaluSearches.length,1,'storefront failure uses official search instead of reloading failed endpoint');
 const officialSearches=await page.evaluate(()=>discoveryTest.searchUrls.filter(url=>url.includes('magazineluiza')));
 assert.equal(officialSearches.length,1);
 assert.equal(new URL(officialSearches[0]).pathname.split('/busca/')[1].replace(/\/$/,'').split('+').map(decodeURIComponent).join(' '),expectedTitle);
 for(const url of magaluSearches)assert.equal(new URL(url).pathname.split('/busca/')[1].replace(/\/$/,'').split('+').map(decodeURIComponent).join(' '),expectedTitle,'retries retain the full catalogue title');
 const amazonSearches=await page.evaluate(()=>discoveryTest.searchUrls.filter(url=>url.includes('amazon')));
 assert(amazonSearches.every(url=>new URL(url).searchParams.get('k')===expectedTitle));
 const posts=await page.evaluate(()=>discoveryTest.posts);
 assert.equal(posts.length,6);
 assert(posts.filter(post=>post.capture.source==='amazon').every(post=>post.capture.price===2690),'saved price is reread after affiliate generation');
 assert.ok(posts.every(p=>p.mode==='offer' && p.productId==='galaxy-s25' && p.capture.version===1));
 assert.equal(posts.filter(p=>p.capture.source==='amazon' && p.affiliateUrl.endsWith('?tag=comparacel06-20')).length,2);
 assert.equal(posts.filter(p=>p.capture.source==='mercadolivre' && p.affiliateUrl.startsWith('https://meli.la/')).length,2);
 assert.equal(posts.filter(p=>p.capture.source==='magalu' && p.affiliateUrl.includes('/magazinecomparacel/') && p.affiliateUrl.includes('seller_id=magazineluiza')).length,2);
 assert.equal(await page.evaluate(()=>discoveryTest.tabs.size),0);
 await page.evaluate(async()=>{
  for(const marketplace of marketplaces){const candidate=state.candidates.find(c=>c.marketplace===marketplace);state.candidates.push({...candidate,url:candidate.url+'&old-draft=extra',capture:null,imported:false,selected:true});}
  await save();
 });
 await page.reload();await page.locator('#manual-mode').evaluate(node=>{node.open=true;});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('recuperada') || document.querySelector('#status').textContent.includes('Seleção ajustada'));
 assert.equal(await page.locator('.offer').count(),6,'legacy drafts also keep at most two cards per marketplace');
 assert.equal(await page.locator('#import').isDisabled(),true,'restoring state never reimports completed offers');
 for(const width of [390,768,1440]){
  await page.setViewportSize({width,height:1000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`no horizontal overflow at ${width}`);
 }
 await page.evaluate(async()=>{
  state.candidates=[];
  await storeSearchResults('amazon',[{marketplace:'amazon',title:'Samsung Galaxy S25 256GB Preto',url:'https://www.amazon.com.br/dp/B000000001',shipping:'domestic'}]);
  await search();
 });
 assert.match(await page.locator('.store-results').nth(1).textContent(),/já estão cadastrados/);
 assert.match(await page.locator('#status').textContent(),/não trouxe novos anúncios/);
 assert.equal(await page.locator('.offer').count(),0);
 // Bulk discovery prepares multiple fichas without publishing or losing reviews.
 await page.evaluate(async()=>{
  state.drafts={};state.targetKey='';state.batch=null;
  state.groups=['bulk-one','bulk-two'].map(id=>({id,product_name:'Samsung Galaxy S25 256GB Preto',platform:'celulares',links:[{marketplace:'kabum',product_url:'https://www.kabum.com.br/produto/123'}]}));
  state.candidates=[];state.searched=[];state.searchStats={};renderGroups();render();await save();
 });
 const postsBeforeBatch=await page.evaluate(()=>discoveryTest.posts.length);
 await page.click('#manual-batch-start');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Lote pesquisado'));
 assert.equal(await page.evaluate(()=>state.batch.cursor),2);
 assert.deepEqual(await page.evaluate(()=>state.batch.ids),['bulk-one','bulk-two']);
 assert.equal(await page.evaluate(()=>discoveryTest.posts.length),postsBeforeBatch,'bulk preparation never publishes unchecked offers');
 for(const id of ['bulk-one','bulk-two']){
  await page.selectOption('#target',id);
  assert.equal(await page.locator('.offer').count(),6,'each ficha retains its own prepared candidates');
  assert.equal(await page.locator('#import').isDisabled(),true,'bulk still requires model review');
 }
 await page.reload();await page.locator('#manual-mode').evaluate(node=>{node.open=true;});await page.waitForFunction(()=>document.querySelector('#batch-progress').textContent.includes('2/2'));
 await page.selectOption('#target','bulk-one');
 assert.equal(await page.locator('.offer').count(),6,'bulk drafts survive reload');
 const searchesBeforeStale=await page.evaluate(()=>discoveryTest.searchUrls.length);
 await page.evaluate(async()=>{
  state.groups.push({id:'draft-adapter',product_name:'Adaptador Apple Mini DisplayPort',platform:'acessorios',links:[]});
  chooseProduct('draft-adapter');renderGroups();render();await save();
 });
 await page.click('#search');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('fora do catálogo publicado'));
 assert.equal(await page.evaluate(()=>discoveryTest.searchUrls.length),searchesBeforeStale,'stale draft selection is blocked before opening a store');
 await page.evaluate(async()=>{
  state.groups.push({id:'draft-adapter',product_name:'Adaptador Apple Mini DisplayPort',platform:'acessorios',links:[]});
  chooseProduct('draft-adapter');state.batch={ids:['draft-adapter','bulk-one'],cursor:1};await save();
 });
 await page.reload();await page.locator('#manual-mode').evaluate(node=>{node.open=true;});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Lista e filas atualizadas'));
 assert.equal(await page.locator('#target option[value="draft-adapter"]').count(),0,'opening the extension removes obsolete catalogue entries without clicking load');
 assert.equal(await page.evaluate(()=>Object.hasOwn(state.drafts,'draft-adapter')),false);
 assert.deepEqual(await page.evaluate(()=>state.batch),{ids:['bulk-one'],cursor:0},'even completed batch entries are purged and cursor recomputed');
 // General run publishes at most one verified offer per store/product, skips an uncertain ASIN, and excludes Shopee.
 await page.click('#load');await page.waitForFunction(()=>!running&&state.groups.length===3);
 await page.locator('#manual-mode').evaluate(node=>{node.open=false;});
 const beforeGeneral=await page.evaluate(()=>{discoveryTest.events=[];discoveryTest.rejectUsed=true;discoveryTest.affiliateUrls=[];discoveryTest.failAffiliateOnce=true;discoveryTest.unknownShipping=true;return discoveryTest.posts.length;});
 await page.click('#general-start');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Busca de afiliados encerrada'),{},{timeout:60000});
 const automatic=await page.evaluate(start=>discoveryTest.posts.slice(start),beforeGeneral);
 const events=await page.evaluate(()=>discoveryTest.events);
 assert(events.indexOf('save:mercadolivre')<events.indexOf('search:amazon'),'saves first store before searching the next');
 assert(events.indexOf('save:amazon')<events.indexOf('search:magalu'),'does not wait for all stores before saving');
 const firstMl=automatic.find(post=>post.capture.source==='mercadolivre');
 assert(events.indexOf('save:mercadolivre')<events.indexOf('close:'+firstMl.capture.pageUrl),'product tab closes only after the save response');
 assert.equal(automatic.length,9,'one offer for each of three stores across three products');
 assert(!(await page.evaluate(()=>discoveryTest.affiliateUrls)).some(url=>url.includes('B000000002')),'unverified offer never spends time generating affiliate');
 assert(automatic.length>0);assert(automatic.every(p=>p.automatic===true&&p.mode==='offer'&&p.capture.source!=='shopee'));
 assert(automatic.every(p=>!p.capture.pageUrl.includes('B000000002')),'unproven ASIN never saved');
 for(const id of ['galaxy-s25','bulk-one','bulk-two'])for(const store of ['amazon','mercadolivre','magalu'])assert(automatic.filter(p=>p.productId===id&&p.capture.source===store).length===1);
 assert.equal(await page.evaluate(()=>state.generalBatch.cursor===state.generalBatch.ids.length),true);
 assert.equal(await page.evaluate(()=>state.generalBatch.pass),1);
 assert((await page.evaluate(()=>discoveryTest.reloads))>0,'transient affiliate failure triggers a page reload');
 assert((await page.evaluate(()=>state.generalBatch.affiliateGenerated))>0);
 assert((await page.evaluate(()=>state.generalBatch.issueCount))>0,'failures are reported while the run continues');
 assert.equal(await page.evaluate(()=>state.generalBatch.updated>0),true);
 // An old run that skipped a completed product must reprocess it under the corrected policy.
 await page.evaluate(async()=>{state.generalBatch={ids:['bulk-one','bulk-two'],cursor:1,updated:0,pending:{'bulk-one:amazon':'Envio não informado'},issues:[],issueCount:1};await save();render();});
 await page.click('#general-start');await page.waitForFunction(()=>state.generalBatch?.policyVersion===9&&state.generalBatch.cursor===state.generalBatch.ids.length&&!running,{},{timeout:60000});
 assert.equal(await page.evaluate(()=>state.generalBatch.policyVersion),9);
 assert.deepEqual(await page.evaluate(()=>state.generalBatch.ids),['bulk-one','bulk-two','galaxy-s25']);
 assert.equal(await page.evaluate(()=>state.generalBatch.cursor),3);
 assert.equal(await page.evaluate(()=>state.generalBatch.updated>0),true,'old pending products are saved after corrected verification');
 // Existing affiliate links are preserved; only the missing store is searched and saved.
 await page.selectOption('#queue-scope','missing');
 const beforeMissing=await page.evaluate(()=>{discoveryTest.onlyMissing=true;state.generalBatch=null;state.drafts={};return {posts:discoveryTest.posts.length,searches:discoveryTest.searchUrls.length};});
 await page.click('#queue-sync');await page.waitForFunction(()=>!running&&state.groups.length===1);
 await page.click('#general-start');await page.waitForFunction(()=>!running&&state.generalBatch?.cursor===1,{},{timeout:30000});
 const missingRun=await page.evaluate(start=>({posts:discoveryTest.posts.slice(start.posts),searches:discoveryTest.searchUrls.slice(start.searches)}),beforeMissing);
 assert.equal(missingRun.posts.length,1);
 assert.equal(missingRun.posts[0].productId,'galaxy-s25','attaches missing link to existing catalog product');
 assert.equal(missingRun.posts[0].capture.source,'magalu');
 assert(missingRun.searches.every(url=>url.includes('magazinevoce')),'does not reopen Amazon or Mercado Livre with valid affiliates');
 const beforeComplete=await page.evaluate(()=>{discoveryTest.allComplete=true;state.generalBatch=null;return {posts:discoveryTest.posts.length,searches:discoveryTest.searchUrls.length};});
 await page.click('#general-start');await page.waitForFunction(()=>state.generalBatch&&!running&&state.generalBatch.cursor===state.generalBatch.ids.length);
 assert.deepEqual(await page.evaluate(()=>({posts:discoveryTest.posts.length,searches:discoveryTest.searchUrls.length})),beforeComplete,'complete product needs no store visit and no writes');
 // A Magalu verification pauses this exact product; resuming completes the same store.
 const beforeGate=await page.evaluate(()=>{discoveryTest.allComplete=false;discoveryTest.magaluCaptcha=true;state.generalBatch=null;state.drafts={};return discoveryTest.posts.length;});
 await page.click('#general-start');await page.waitForFunction(()=>!running&&paused);
 assert.equal(await page.evaluate(()=>state.generalBatch.cursor),0,'verification never advances past the current product');
 assert.equal(await page.evaluate(()=>state.generalBatch.jobs['galaxy-s25:magalu'].status),'waiting_user');
 assert.equal(await page.evaluate(()=>Object.keys(state.generalBatch.pending||{}).length),1,'blocked store remains pending');
 assert.equal(await page.evaluate(()=>discoveryTest.posts.length),beforeGate);
 await page.evaluate(()=>{discoveryTest.magaluCaptcha=false;});
 await page.click('#general-start');await page.waitForFunction(()=>state.generalBatch&&!running&&state.generalBatch.cursor===state.generalBatch.ids.length);
 assert.equal(await page.evaluate(()=>state.generalBatch.jobs['galaxy-s25:magalu'].status),'saved');
 assert.equal(await page.evaluate(()=>Object.keys(state.generalBatch.pending||{}).length),0);
 const resumed=await page.evaluate(start=>({posts:discoveryTest.posts.slice(start),batch:state.generalBatch}),beforeGate);
 assert.equal(resumed.posts.length,1);
 // The dedicated single-link queue excludes products that already have multiple affiliates.
 await page.evaluate(()=>{discoveryTest.singleQueueFixture=true;state.generalBatch=null;state.generalQueues={};state.drafts={};});
 await page.selectOption('#queue-scope','single');await page.click('#load');
 await page.waitForFunction(()=>!running&&state.groups.length===3);
 assert.match(await page.locator('#queue-summary').textContent(),/^1 produto elegível agora/);
 const beforeSingle=await page.evaluate(()=>discoveryTest.posts.length);
 await page.click('#general-start');await page.waitForFunction(()=>!running&&state.generalBatch?.cursor===1);
 const singleWrites=await page.evaluate(start=>discoveryTest.posts.slice(start),beforeSingle);
 assert.equal(singleWrites.length,3,'one affiliate from each missing marketplace');
 assert(singleWrites.every(write=>write.productId==='bulk-one'),'all writes stay on the original KaBuM-only product');
 assert.deepEqual(await page.evaluate(()=>state.generalBatch.ids),['bulk-one']);
 assert((await page.evaluate(()=>state.groups.find(product=>product.id==='bulk-one').links.length))===4,'original KaBuM link is preserved');
 // A captured affiliate stays open if the API does not confirm persistence.
 const beforeFailedSave=await page.evaluate(()=>{discoveryTest.failSave=true;state.generalBatch=null;state.drafts={};return discoveryTest.posts.length;});
 await page.click('#general-start');await page.waitForFunction(()=>!running&&paused);
 assert.equal(await page.evaluate(()=>discoveryTest.posts.length),beforeFailedSave);
 assert.equal(await page.evaluate(()=>state.generalBatch.cursor),0);
 assert.equal(await page.evaluate(()=>state.generalBatch.jobs['bulk-one:mercado-livre'].status),'error');
 assert.equal(await page.evaluate(()=>Boolean(state.tabId&&discoveryTest.tabs.has(state.tabId))),true,'failed persistence keeps the affiliate page open');
 assert.match(await page.evaluate(()=>state.candidates.find(candidate=>candidate.marketplace==='mercado-livre').affiliateUrl),/^https:\/\/meli\.la\//);
 await page.evaluate(()=>{discoveryTest.failSave=false;});
 await page.click('#general-start');await page.waitForFunction(()=>state.generalBatch&&!running&&state.generalBatch.cursor===state.generalBatch.ids.length);
 assert.equal(await page.evaluate(()=>discoveryTest.posts.length),beforeFailedSave+3);
 assert.match(await page.locator('#store-progress a').first().textContent(),/Ver afiliado salvo/);
 await page.setViewportSize({width:390,height:1000});await page.goto('http://localhost:3000/popup.html');
 await page.screenshot({path:'/tmp/comparacel-extension-preview/panel.png',fullPage:true});
 assert.equal(await page.locator('#discovery').isVisible(),true);
 assert.equal(await page.locator('#automation-monitor').isVisible(),false,'manual mode does not show queue progress');
 await page.locator('#automation-mode').click();
 assert.equal(await page.locator('#automation-monitor').isVisible(),true,'automation mode restores queue progress');
 assert.match(await page.locator('#automation-monitor-count').textContent(),/produtos processados/);
 await page.evaluate(async()=>{
  discoveryTest.tabs.set(987,{id:987,url:chrome.runtime.getURL('discovery.html'),active:false});
  await chrome.storage.local.set({'comparacel:automation-progress':{total:10,processed:5,updated:8,issues:2,status:'running',updatedAt:Date.now(),product:'Produto em teste',message:'Conferindo Amazon',lastIssue:'Amazon: modelo diferente',automationTabId:987}});
 });
 assert.equal(await page.locator('#automation-monitor-count').textContent(),'5 de 10 produtos processados');
 assert.equal(await page.locator('#automation-monitor-product').textContent(),'Produto em teste');
 assert.match(await page.locator('#automation-monitor-stats').textContent(),/8 ofertas salvas/);
 assert.equal(await page.locator('#automation-monitor-message').textContent(),'Conferindo Amazon');
 assert.match(await page.locator('#automation-monitor-issue').textContent(),/modelo diferente/);
 const tabsBeforeOpen=await page.evaluate(()=>discoveryTest.tabs.size);await page.click('#automation-open');
 assert.equal(await page.evaluate(()=>discoveryTest.tabs.size),tabsBeforeOpen,'returning to automation reuses its tab');
 assert.equal(await page.evaluate(()=>discoveryTest.tabs.get(987).active),true);
 await page.click('#automation-pause');
 assert.equal(await page.evaluate(()=>discoveryTest.data['comparacel:automation-control'].action),'pause');

 assert.deepEqual(errors,[]);
 console.log('Discovery browser flow passed: single-link queue, KaBuM preservation, three missing affiliates, Magalu fallback, verification pause/resume, immediate writes and responsive layouts.');
}finally{await browser.close();}
