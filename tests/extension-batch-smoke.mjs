// Browser flow with mocked Chrome APIs; no requests to stores or production data.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import packaged from '@sparticuz/chromium';
packaged.setGraphicsMode=false;
const browser=await chromium.launch({args:packaged.args,executablePath:await packaged.executablePath(),headless:true});
try {
  const page=await browser.newPage();
  const html=(await readFile('extensions/comparacel-collector/batch.html','utf8')).replace('<script src="batch.js"></script>','').replaceAll(/<link[^>]+>/g,'');
  await page.route('http://localhost:3000/**',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.goto('http://localhost:3000/batch-test');
  await page.evaluate(()=>{
    const item={productId:'phone',name:'Phone',source:'mercadolivre',storeId:'mercado-livre',identity:'item-MLB1234567890',offerUrl:'https://meli.la/owner',pageUrl:'https://produto.mercadolivre.com.br/MLB-1234567890-phone'};
    const data={site:'http://localhost:3000',key:'ccx_'+'a'.repeat(64)};
    const tabs=new Map();let nextId=1;
    globalThis.batchTest={data,tabs,posts:[],blocked:true,missing:false};
    // Virtual clock: every wait advances time instantly (store pacing, cooldowns, rounds).
    const timer=window.setTimeout.bind(window),realNow=Date.now.bind(Date);let offset=0;
    Date.now=()=>realNow()+offset;
    window.setTimeout=(fn,ms,...args)=>{offset+=Number(ms)||0;return timer(fn,1,...args);};
    globalThis.chrome={
      storage:{local:{get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(key=>[key,structuredClone(data[key])])),set:async values=>Object.assign(data,structuredClone(values))}},
      permissions:{request:async()=>true},
      tabs:{create:async options=>{const tab={id:nextId++,url:options.url,status:'complete'};tabs.set(tab.id,tab);return tab;},get:async id=>{if(!tabs.has(id))throw new Error('Closed');return tabs.get(id);},remove:async id=>tabs.delete(id),update:async()=>{}},
      scripting:{executeScript:async options=>{
        if(options.files)return [];
        if(options.args)return [{result:batchTest.affiliateFailure?{error:"Entre na conta de afiliado"}:{url:"https://meli.la/novo"}}];
        return [{result:batchTest.blocked?{error:'Conclua a verificação do Mercado Livre e abra o produto.'}:batchTest.missing?{error:'O preço principal não está disponível na página.',unavailableCapture:{source:'mercadolivre',pageUrl:item.pageUrl,price:null}}:{capture:{source:'mercadolivre',pageUrl:item.pageUrl,price:123}}}];
      }}
    };
    window.fetch=async (_url,options)=>{
      if(String(_url).includes('capabilities=1'))return new Response(JSON.stringify({capabilities:{batchAffiliateRefresh:!batchTest.oldServer}}));
      if(options.method==='GET')return new Response(JSON.stringify({queue:batchTest.queue || [item,{...item,productId:'changed',name:'Changed'}]}));
      const body=JSON.parse(options.body);batchTest.posts.push(body);
      if(body.mode==='unavailable' && body.productId==='changed')return new Response(JSON.stringify({message:'Link desativado'}));
      return body.productId==='changed'?new Response(JSON.stringify({error:'O anúncio não corresponde à oferta cadastrada.'}),{status:409}):new Response(JSON.stringify({message:'OK',product:{offers:[{storeId:body.storeId,externalId:body.expectedIdentity,url:batchTest.keepOldAffiliate?body.offerUrl:body.affiliateUrl}]}}));
    };
  });
  await page.addScriptTag({content:await readFile('extensions/comparacel-collector/batch.js','utf8')});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Conectado'));
  // Default is price only, unattended: the defaults never touch the affiliate link.
  assert.equal(await page.locator('input[value="affiliate"]').isChecked(),false);
  assert.equal(await page.locator('input[value="specs"]').isChecked(),false);
  assert.equal(await page.locator('#unattended').isChecked(),true);
  await page.uncheck('#unattended');
  await page.check('input[value="affiliate"]');
  await page.click('#load');
  await page.waitForFunction(()=>document.querySelector('#counts').textContent.startsWith('0 de 2'));
  assert.equal(await page.locator('#remaining-count').textContent(),'2');
  assert.equal(await page.locator('#queue-list li').count(),2);
  await page.click('#start');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Atualização pausada'));
  assert.equal(await page.evaluate(()=>batchTest.posts.length),0);
  assert.equal(await page.evaluate(()=>batchTest.data.priceBatch.index),0);
  assert.equal(await page.locator('#skip').isVisible(),true);
  await page.evaluate(()=>{batchTest.blocked=false;});
  await page.click('#start');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('concluída'));
  assert.match(await page.locator('#counts').textContent(),/^2 de 2 ofertas conferidas; 1 atualizadas; 0 indisponíveis; 1 para revisão\. ≈ [\d.]+ s por oferta/);
  assert.equal(await page.locator('#remaining-count').textContent(),'0');
  assert.equal(await page.locator('#updated-count').textContent(),'1');
  assert.equal(await page.locator('#failed-count').textContent(),'1');
  assert.equal(await page.locator('#queue-list li').count(),0);
  await page.selectOption('#list-filter','failed');
  assert.equal(await page.locator('#queue-list li').count(),1);
  assert.match(await page.locator('#queue-list').textContent(),/Changed/);
  await page.selectOption('#list-filter','all');
  assert.equal(await page.locator('#queue-list li').count(),2);
  await page.selectOption('#list-filter','pending');
  assert.equal(await page.evaluate(()=>batchTest.tabs.size),0);
  const saved=await page.evaluate(()=>batchTest.data.priceBatch);
  assert.equal(saved.results[0].ok,true);assert.equal(saved.results[1].ok,false);assert.equal(saved.results[1].disabled,undefined);
  assert.equal(await page.evaluate(()=>batchTest.posts.some(post=>post.mode==='unavailable' && post.productId==='changed')),false);
  const post=await page.evaluate(()=>batchTest.posts[0]);
  assert.equal(post.affiliateUrl,'https://meli.la/novo');assert.equal(post.mode,'price');assert.equal(post.batch,true);assert.equal(post.offerUrl,'https://meli.la/owner');assert.equal(post.storeId,'mercado-livre');
  await page.click('#load');
  await page.evaluate(()=>{batchTest.keepOldAffiliate=true;});
  await page.click('#start');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Atualização pausada'));
  assert.equal(await page.locator('#updated-count').textContent(),'0');
  assert.match(await page.locator('#status').textContent(),/não confirmou o novo link/);
  assert.equal(await page.evaluate(()=>batchTest.data.priceBatch.index),0);
  await page.evaluate(()=>{batchTest.keepOldAffiliate=false;});
  await page.click('#load');
  await page.evaluate(()=>{batchTest.affiliateFailure=true;batchTest.posts=[];});
  await page.click('#start');
  // A missing affiliate button no longer stops the queue: the price is saved and the link kept.
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('concluída'));
  assert.equal(await page.evaluate(()=>batchTest.posts[0].affiliateUrl),undefined);
  assert.equal(await page.evaluate(()=>batchTest.posts[0].mode),'price');
  assert.equal(await page.evaluate(()=>batchTest.data.priceBatch.results[0].affiliateError),'Entre na conta de afiliado');
  assert.match(await page.locator('#results').textContent(),/afiliado não renovado/);
  assert.equal(await page.locator('#retry-affiliate').isDisabled(),false);
  assert.equal(await page.evaluate(()=>batchTest.tabs.size),0);
  await page.evaluate(()=>{batchTest.affiliateFailure=false;});
  await page.click('#load');
  await page.evaluate(()=>{batchTest.blocked=true;});
  await page.click('#start');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Atualização pausada'));
  await page.click('#skip');
  await page.waitForFunction(()=>document.querySelector('#counts').textContent.startsWith('1 de 2'));
  assert.equal(await page.evaluate(()=>batchTest.tabs.size),0);
  assert.match(await page.locator('#results').textContent(),/Separado para revisão manual/);
  await page.click('#load');
  await page.evaluate(()=>{batchTest.blocked=false;batchTest.missing=true;batchTest.posts=[];});
  await page.click('#start');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('concluída'));
  assert.match(await page.locator('#counts').textContent(),/0 atualizadas; 2 indisponíveis; 0 para revisão/);
  assert.equal(await page.evaluate(()=>batchTest.posts[0].mode),'unavailable');
  assert.equal(await page.evaluate(()=>batchTest.posts[0].capture.price),null);
  assert.match(await page.locator('#results').textContent(),/Oferta marcada como indisponível/);
  await page.evaluate(()=>{
    const base=batchTest.data.priceBatch.queue[0];
    batchTest.queue=[{...base,source:'amazon'}, {...base,source:'mercadolivre',name:'Mercado Livre'}, {...base,source:'shopee',name:'Shopee'}];
    batchTest.missing=false;batchTest.posts=[];
  });
  assert.equal(await page.locator('input[value="amazon"]').count(),0);
  // Shopee prices come from the site: the store starts unchecked.
  assert.deepEqual(await page.evaluate(()=>batchTest.data.priceBatch.marketplaces),['mercadolivre']);
  await page.check('input[value="shopee"]');
  await page.click('#load');
  await page.waitForFunction(()=>batchTest.data.priceBatch.marketplaces.join(',')==='mercadolivre,shopee');
  await page.uncheck('input[value="shopee"]');
  assert.equal(await page.locator('#start').isDisabled(),true);
  assert.match(await page.locator('#marketplace-help').textContent(),/Seleção alterada/);
  await page.click('#load');
  await page.waitForFunction(()=>document.querySelector('#remaining-count').textContent==='1');
  assert.equal(await page.locator('#remaining-count').textContent(),'1');
  assert.deepEqual(await page.evaluate(()=>batchTest.data.priceBatch.marketplaces),['mercadolivre']);
  assert.deepEqual(await page.evaluate(()=>batchTest.data.priceBatch.queue.map(item=>item.source)),['mercadolivre']);
  await page.click('#start');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('concluída'));
  assert.equal(await page.evaluate(()=>batchTest.posts.length),1);
  assert.equal(await page.evaluate(()=>batchTest.posts[0].capture.source),'mercadolivre');
  await page.uncheck('input[value="mercadolivre"]');
  assert.equal(await page.locator('#load').isDisabled(),true);
  assert.equal(await page.locator('#start').isDisabled(),true);
  assert.match(await page.locator('#marketplace-help').textContent(),/pelo menos um/);
  await page.check('input[value="mercadolivre"]');
  await page.check('input[value="shopee"]');
  await page.click('#load');
  await page.waitForFunction(()=>batchTest.data.priceBatch.marketplaces.join(',')==='mercadolivre,shopee');
  assert.deepEqual(await page.evaluate(()=>batchTest.data.priceBatch.queue.map(item=>item.source)),['mercadolivre','shopee']);
  await page.uncheck('input[value="shopee"]');
  await page.click('#load');
  await page.waitForFunction(()=>batchTest.data.priceBatch.marketplaces.join(',')==='mercadolivre');
  await page.evaluate(()=>{batchTest.oldServer=true;batchTest.posts=[];});
  await page.click('#start');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Publique a atualização do servidor'));
  assert.equal(await page.evaluate(()=>batchTest.posts.length),0);
  assert.equal(await page.evaluate(()=>batchTest.tabs.size),0);
  assert.equal(await page.evaluate(()=>batchTest.data.priceBatch.index),0);
  // Price only + unattended: blocks rest the store and the queue goes on without pausing.
  await page.evaluate(()=>{batchTest.oldServer=false;batchTest.posts=[];batchTest.blocked=true;});
  await page.check('#unattended');
  await page.uncheck('input[value="affiliate"]');
  await page.check('input[value="shopee"]');
  await page.click('#load');
  await page.waitForFunction(()=>batchTest.data.priceBatch.marketplaces.join(',')==='mercadolivre,shopee' && document.querySelector('#start').disabled===false);
  await page.click('#start');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('concluída'),null,{timeout:60000});
  assert.equal(await page.evaluate(()=>batchTest.posts.length),0);
  assert.equal(await page.evaluate(()=>batchTest.data.priceBatch.results.every(result=>!result.ok && result.transient)),true);
  await page.evaluate(()=>{batchTest.blocked=false;batchTest.posts=[];});
  await page.click('#load');
  await page.waitForFunction(()=>document.querySelector('#start').disabled===false);
  await page.click('#start');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('concluída'),null,{timeout:60000});
  const pricePosts=await page.evaluate(()=>batchTest.posts);
  assert.equal(pricePosts.length,2);
  for(const post of pricePosts){assert.equal(post.affiliateUrl,undefined);assert.deepEqual(post.fields,{specs:false,image:false});}
  // Continuous mode reloads the queue after the interval and keeps going until paused.
  await page.evaluate(()=>{batchTest.posts=[];});
  await page.check('#continuous');
  await page.selectOption('#round-interval','5');
  await page.click('#load');
  await page.waitForFunction(()=>document.querySelector('#start').disabled===false);
  await page.click('#start');
  await page.waitForFunction(()=>batchTest.data.priceBatch.round>=3,null,{timeout:60000});
  await page.click('#pause');
  await page.waitForFunction(()=>document.querySelector('#pause').disabled);
  assert.ok(await page.evaluate(()=>batchTest.posts.length)>=4);
  assert.ok(await page.evaluate(()=>batchTest.data.priceBatch.history.length)>=2);
  // Prefetched background tabs are closed when the run stops.
  assert.equal(await page.evaluate(()=>batchTest.tabs.size),0);
  assert.equal(await page.evaluate(()=>batchTest.data.priceBatch.prefetch),null);
  assert.deepEqual(await page.evaluate(()=>batchTest.data.batchOptions),{unattended:true,continuous:true,intervalMin:5,speed:'fast'});
  console.log('Batch browser flow passed: queue, challenge pause, resume, exact-offer payload, pending failure and progress.');
} finally {await browser.close();}
