import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import packaged from '@sparticuz/chromium';
packaged.setGraphicsMode=false;
const browser=await chromium.launch({args:packaged.args,executablePath:await packaged.executablePath(),headless:true});
const asin='B0GTNCMWRB';
try{
 const page=await browser.newPage();
 const card=(id,condition,price,extra='')=>`<div id="aod-offer"><h5 id="aod-offer-heading">${condition}</h5><input name="asin" value="${id}"><div id="aod-offer-price"><span class="a-price"><span class="a-offscreen">R$ ${price}</span></span></div>${extra}<button class="cart">Adicionar ao carrinho</button></div>`;
 await page.route('https://www.amazon.com.br/**',r=>r.fulfill({contentType:'text/html',body:`<span id="productTitle">Ar Condicionado Hi Wall LG Dual Inverter Voice AI 9.000 Btus Quente e Frio 220v R-32</span><span id="bylineInfo">Marca: LG</span><img id="landingImage" src="https://example.com/lg.jpg"><aside><span class="a-price"><span class="a-offscreen">R$ 100,00</span></span>Recomendação</aside><div id="buybox"><a id="aod-ingress-link" href="#">Ver todas as opções de compra</a></div><div id="aod-container" style="display:none">${card(asin,'Usado','500,00')}${card('B000000001','Novo','600,00')}${card(asin,'Novo','700,00','Envio internacional')}${card(asin,'Novo','2.300,00','Enviado do Brasil')}${card(asin,'Novo','2.100,00','Enviado do Brasil')}</div><script>globalThis.cartClicks=0;document.querySelectorAll('.cart').forEach(b=>b.onclick=()=>cartClicks++);document.querySelector('#aod-ingress-link').onclick=e=>{document.querySelector('#aod-container').style.display='block';};</script>`}));
 await page.goto(`https://www.amazon.com.br/dp/${asin}`);
 for(const name of ['discovery-core.js','collect.js','discovery-reader.js'])await page.addScriptTag({content:await readFile('extensions/comparacel-collector/'+name,'utf8')});
 await assert.rejects(page.evaluate(()=>collectProduct()),/preço principal/);
 await page.evaluate(()=>prepareProductCollection());
 let capture=await page.evaluate(()=>collectProduct());assert.equal(capture.price,2100);assert.equal(capture.brand,'LG');
 assert.equal(await page.evaluate(()=>comparacelReadCondition()),'new');assert.equal(await page.evaluate(()=>comparacelReadShippingOrigin()),'domestic');assert.equal(await page.evaluate(()=>cartClicks),0);
 await page.evaluate(()=>document.querySelector('#aod-container').style.display='none');
 await assert.rejects(page.evaluate(()=>collectProduct()),/preço principal/);
 await page.evaluate(()=>prepareProductCollection());assert.equal((await page.evaluate(()=>collectProduct())).price,2100);
 // A visible, blank main-price placeholder must not prevent reading the drawer.
 await page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<div id="corePriceDisplay_desktop_feature_div"><span class="a-price"><span class="a-offscreen"> </span></span></div>'));
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/collect.js','utf8')});
 await page.evaluate(()=>prepareProductCollection());assert.equal((await page.evaluate(()=>collectProduct())).price,2100);
 await page.evaluate(()=>document.querySelector('#corePriceDisplay_desktop_feature_div').remove());
 // Amazon also puts aod-price-N on the price span itself, without a wrapper.
 await page.evaluate(()=>{
  for(const node of document.querySelectorAll('#aod-offer-price')){
   const span=node.querySelector('.a-price');span.id='aod-price-0';node.replaceWith(span);
  }
 });
 await page.evaluate(()=>prepareProductCollection());assert.equal((await page.evaluate(()=>collectProduct())).price,2100);
 // Decomposed whole/fraction markup must work on that same root element.
 await page.evaluate(()=>{
  for(const node of document.querySelectorAll('[id="aod-price-0"]')){
   const raw=node.textContent.match(/([\d.]+),(\d{2})/);
   node.innerHTML=`<span class="a-offscreen"> </span><span class="a-price-whole">${raw[1]},</span><span class="a-price-fraction">${raw[2]}</span>`;
  }
 });
 await page.evaluate(()=>prepareProductCollection());assert.equal((await page.evaluate(()=>collectProduct())).price,2100);
 // Exercise the real affiliate reader after collecting an alternate offer.
 await page.evaluate(()=>{
  document.body.insertAdjacentHTML('beforeend','<div id="aod-close"><button data-action="close-all-offers-display">Fechar</button></div><div id="amzn-assoc-stripe"><button id="amzn-ss-get-link-button">Obter link</button><div id="amzn-ss-popover" style="display:none"><textarea></textarea></div></div>');
  document.querySelector('#aod-close button').onclick=()=>document.querySelector('#aod-container').style.display='none';
  document.querySelector('#amzn-ss-get-link-button').onclick=()=>{
   if(document.querySelector('#aod-container').style.display!=='none')throw Error('Drawer blocks SiteStripe');
   document.querySelector('#amzn-ss-popover').style.display='block';const url=new URL(location.href);url.hash='';url.searchParams.set('tag','comparacel06-20');document.querySelector('textarea').value=url.href;
  };
 });
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/amazon-affiliate.js','utf8')});
 const affiliate=await page.evaluate(()=>comprarJogoGetAmazonAffiliateLink(location.href));assert(affiliate.includes('tag=comparacel06-20'));
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/collect.js','utf8')});
 await page.evaluate(()=>prepareProductCollection());assert.equal((await page.evaluate(()=>collectProduct())).price,2100);
 // A visible main offer keeps its own price and does not open buying choices.
 await page.evaluate(()=>{document.querySelector('#aod-container').style.display='none';document.body.insertAdjacentHTML('beforeend','<div id="corePriceDisplay_desktop_feature_div"><span class="a-price"><span class="a-offscreen">R$ 2.500,00</span></span></div>');});
 await page.evaluate(()=>prepareProductCollection());capture=await page.evaluate(()=>collectProduct());assert.equal(capture.price,2500);assert.equal(await page.locator('[data-comparacel-amazon-offer]').count(),0);assert.equal(await page.evaluate(()=>cartClicks),0);
 console.log('Buying choices passed: new same-ASIN price, used/imported/wrong-ASIN/recommendation prices excluded, drawer reopened, main offer preserved, no cart changes.');
}finally{await browser.close();}
