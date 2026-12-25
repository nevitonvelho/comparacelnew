import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:470,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
 await page.route('https://extension.test/**',async route=>{const path=new URL(route.request().url()).pathname.slice(1)||'popup.html';const type=path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':path.endsWith('.png')?'image/png':'text/html';try{await route.fulfill({body:await readFile('extensions/comparacel-collector/'+path),contentType:type});}catch{await route.fulfill({status:404,body:''});}});
 await page.addInitScript(()=>{
  const tabs={1:{id:1,url:'https://produto.mercadolivre.com.br/MLB-1234567890-xbox'},2:{id:2,url:'https://www.amazon.com.br/dp/B087654321'}};
  const progress={status:'running',total:100,processed:8,updated:4,affiliates:5,updatedAt:Date.now(),product:'Fone da automação',results:{recent:[]}};
  const storage={site:'https://comparacel.com.br',key:'ccx_'+'a'.repeat(64),'comparacel:automation-progress':progress},listeners=[];
  globalThis.panelTest={active:1,storage,tabs,targets:[],emit(value){storage['comparacel:automation-progress']=value;for(const cb of listeners)cb({'comparacel:automation-progress':{newValue:value}},'local');}};
  globalThis.fetch=async url=>new Response(JSON.stringify(String(url).includes('pageUrl=')?{product:null,suggestions:[{id:'wrong-headset',name:'Headset Razer BlackShark V2',category:'fones-de-ouvido',offers:[],editPath:'/painel/produtos/wrong-headset'}]}:{categories:[{id:'consoles-e-controles',name:'Consoles e controles'},{id:'fones-de-ouvido',name:'Fones'}]}),{headers:{'Content-Type':'application/json'}});
  globalThis.chrome={runtime:{getManifest:()=>({version:'1.13.3'}),getURL:p=>'https://extension.test/'+p},storage:{local:{get:async keys=>typeof keys==='string'?{[keys]:storage[keys]}:Object.fromEntries(keys.map(k=>[k,storage[k]])),set:async values=>Object.assign(storage,structuredClone(values))},onChanged:{addListener:cb=>listeners.push(cb)}},tabs:{query:async()=>[tabs[panelTest.active]],get:async id=>tabs[id]},scripting:{executeScript:async options=>{panelTest.targets.push(options.target.tabId);if(options.files)return [];if(options.args)return [{result:'https://meli.la/aba'+options.target.tabId}];const id=options.target.tabId;return [{result:{data:{version:1,source:id===1?'mercadolivre':'amazon',pageUrl:tabs[id].url,capturedAt:new Date().toISOString(),name:id===1?'Xbox manual':'Outro anúncio',price:id===1?100:null,brand:'Marca',description:'',imageUrl:'',condition:'standard',specs:[]}}}];}}};
 });
 await page.goto('https://extension.test/popup.html',{waitUntil:'networkidle'});
 assert.equal(await page.locator('#manual-panel').isVisible(),true);assert.equal(await page.locator('#automation-panel').isVisible(),false);
 assert.equal(await page.locator('#preview').isVisible(),false,'Running automation must not trigger an automatic manual capture');
 await page.locator('#collect').click();await page.waitForFunction(()=>!document.querySelector('#preview').hidden);
 await page.waitForFunction(()=>document.querySelector('#match-status').textContent.includes('Sugestão'));
 assert.equal(await page.locator('#product').inputValue(),'','Suggestions must not be auto-selected');
 assert.equal(await page.locator('#category').isEnabled(),true);
 await page.locator('#category').selectOption('consoles-e-controles');
 await page.locator('.product-card[data-value="wrong-headset"]').click();assert.equal(await page.locator('.product-card[aria-checked=true]').getAttribute('data-value'),'wrong-headset');assert.equal(await page.locator('#category').isDisabled(),true);
 assert.equal(await page.locator('#category').inputValue(),'fones-de-ouvido');
 await page.locator('#reject-product').click();
 assert.equal(await page.locator('#product').inputValue(),'');assert.equal(await page.locator('#category').isEnabled(),true);
 assert.equal(await page.locator('#category').inputValue(),'consoles-e-controles');assert.equal(await page.locator('#import').isVisible(),true);
 assert.equal(await page.locator('#name').innerText(),'Xbox manual');await page.locator('#affiliate').fill('https://example.org/manual');
 await page.evaluate(()=>{panelTest.active=2;panelTest.emit({...panelTest.storage['comparacel:automation-progress'],processed:9,product:'Celular da fila'});});
 assert.equal(await page.locator('#name').innerText(),'Xbox manual');assert.equal(await page.locator('#affiliate').inputValue(),'https://example.org/manual');
 await page.locator('#automation-mode').click();assert.equal(await page.locator('#automation-monitor-product').innerText(),'Celular da fila');assert.equal(await page.locator('#manual-panel').isVisible(),false);
 await page.locator('#manual-mode').click();assert.equal(await page.locator('#name').innerText(),'Xbox manual');
 await page.locator('#get-affiliate').click();await page.waitForFunction(()=>document.querySelector('#affiliate').value.includes('/aba'));assert((await page.locator('#affiliate').inputValue()).endsWith('/aba1'),'Affiliate generation must use the captured tab even after automation changes active focus');
 await page.locator('#collect').click();await page.waitForFunction(()=>document.querySelector('#name').textContent==='Outro anúncio');
 // Amazon: the site fills in price and link, so nothing is asked and a missing page price does not block.
 assert.equal(await page.locator('#affiliate').isVisible(),false);assert.equal(await page.locator('#get-affiliate').isVisible(),false);assert.equal(await page.locator('#amazon-help').isVisible(),true);
 await page.locator('#category').selectOption('consoles-e-controles');
 assert.equal(await page.locator('#import').isEnabled(),true);assert.match(await page.locator('#price').innerText(),/confirmado pela Amazon/);
 await page.screenshot({path:'test-results/extension-amazon.png',fullPage:true});
 const drafts=await page.evaluate(()=>Object.entries(panelTest.storage).filter(([key])=>key.startsWith('productDraft:')).map(([key,value])=>({key,name:value.capture.name})));
 assert(drafts.some(d=>d.key.startsWith('productDraft:1:')&&d.name==='Xbox manual'));assert(drafts.some(d=>d.key.startsWith('productDraft:2:')&&d.name==='Outro anúncio'));
 await mkdir('test-results/extension-panel-modes',{recursive:true});await page.screenshot({path:'test-results/extension-panel-modes/manual.png',fullPage:true});await page.locator('#automation-mode').click();await page.screenshot({path:'test-results/extension-panel-modes/automation.png',fullPage:true});
 assert.deepEqual(errors,[]);console.log('Manual and automation modes, tab-bound affiliate generation and separate drafts passed.');
}finally{await browser.close();}
