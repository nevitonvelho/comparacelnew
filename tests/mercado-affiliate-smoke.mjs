import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import packaged from '@sparticuz/chromium';
packaged.setGraphicsMode=false;
const browser=await chromium.launch({executablePath:await packaged.executablePath(),headless:true,args:packaged.args});
try {
 const page=await browser.newPage();
 const url='https://www.mercadolivre.com.br/p/MLB12345678?wid=MLB87654321';
 await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<h1>Produto</h1>'}));
 await page.goto(url);
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/affiliate.js','utf8')});
 for(const fragment of ['<input value="https://meli.la/field">','<p>https://meli.la/text</p>','<a href="https://meli.la/anchor">Abrir link</a>','<button data-clipboard-text="https://meli.la/attribute">Copiar</button>']) {
  await page.setContent('<div role="dialog"><h2>Compartilhar link de afiliado</h2>'+fragment+'</div>');
  assert.match(await page.evaluate(url=>globalThis.comprarJogoGetAffiliateLink(url),url),/^https:\/\/meli.la\//);
 }
 await page.setContent('<button id="ordinary-share">Compartilhar</button><div role="dialog" id="ordinary"><h2>Compartilhe este produto</h2><button aria-label="Fechar" id="close-ordinary">×</button><button id="ordinary-copy">Copiar link</button></div><header>Afiliados Métricas Configurações Conferir ofertas<button id="share">Compartilhar</button></header>');
 await page.evaluate(()=>{
  globalThis.ordinaryClicks=0;
  document.querySelector('#ordinary-share').onclick=()=>ordinaryClicks++;
  document.querySelector('#ordinary-copy').onclick=()=>ordinaryClicks++;
  document.querySelector('#close-ordinary').onclick=()=>document.querySelector('#ordinary').remove();
 });
 await page.evaluate(()=>{
  globalThis.clipboardWrites=0;
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{clipboardWrites++;}}});
  globalThis.originalWrite=navigator.clipboard.writeText;
  document.querySelector('#share').onclick=()=>{
   document.body.insertAdjacentHTML('beforeend','<div role="dialog"><h2>Gerar link / ID de produto</h2><button id="copy">Copiar link</button></div>');
   document.querySelector('#copy').onclick=()=>navigator.clipboard.writeText('https://meli.la/copied');
  };
 });
 assert.equal(await page.evaluate(url=>globalThis.comprarJogoGetAffiliateLink(url),url),'https://meli.la/copied');
 assert.equal(await page.evaluate(()=>navigator.clipboard.writeText===originalWrite),true,'copy hook restored');
 assert.equal(await page.evaluate(()=>ordinaryClicks),0,'ignores ordinary product sharing and copy');
 assert.equal(await page.locator('#ordinary').count(),0,'closes ordinary share modal before opening affiliates');
 assert.equal(await page.evaluate(()=>clipboardWrites),0,'does not change or read the clipboard');
 const tvUrl='https://www.mercadolivre.com.br/smart-tv-philips-50-4k-50pug7300-comando-de-voz-bluetooth/p/MLB57723340?pdp_filters=item_id:MLB4516658475';
 await page.goto(tvUrl);
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/affiliate.js','utf8')});
 await page.setContent('<button id="wrong">Compartilhar</button><header>Afiliados Métricas Configurações<button id="right">Compartilhar</button></header>');
 await page.evaluate(()=>{
  globalThis.wrongClicked=false;
  document.querySelector('#wrong').onclick=()=>{wrongClicked=true;};
  document.querySelector('#right').onclick=()=>document.body.insertAdjacentHTML('beforeend','<div role="dialog"><h2>Gerar link de afiliado</h2><input value="https://meli.la/philips"></div>');
 });
 assert.equal(await page.evaluate(url=>globalThis.comprarJogoGetAffiliateLink(url),tvUrl),'https://meli.la/philips');
 assert.equal(await page.evaluate(()=>wrongClicked),false);
 console.log('Mercado Livre affiliate reader passed: input, text, anchors, data attributes, portal copy action and clipboard restoration.');
}finally{await browser.close();}
