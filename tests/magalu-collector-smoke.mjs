// Offline DOM fixtures; no production data or real store requests.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import packaged from '@sparticuz/chromium';
packaged.setGraphicsMode=false;
const browser=await chromium.launch({args:packaged.args,executablePath:await packaged.executablePath(),headless:true});
try{
 const page=await browser.newPage();
 const url='https://www.magazinevoce.com.br/magazinecomparacel/geladeira-refrigerador-midea/p/240733300/ed/ref2/?seller_id=magazineluiza';
 const product={'@type':'Product',sku:'240733300',name:'Geladeira Refrigerador Midea 394L',brand:{name:'Midea'},image:'https://a-static.mlcdn.com.br/image.jpg',description:'Frost free duplex',additionalProperty:[{name:'Capacidade',value:'394 L'}],offers:{'@type':'Offer',priceCurrency:'BRL',price:'1999.90',availability:'https://schema.org/InStock',itemCondition:'https://schema.org/NewCondition'}};
 await page.route('https://www.magazinevoce.com.br/**',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:`<h1>${product.name}</h1><script type="application/ld+json">${JSON.stringify(product)}</script>`}));
 await page.goto(url);await page.addScriptTag({content:await readFile('extensions/comparacel-collector/collect.js','utf8')});
 const capture=await page.evaluate(()=>collectProduct());
 assert.equal(capture.source,'magalu');assert.equal(capture.price,1999.9);assert.equal(capture.pageUrl,url);assert.equal(capture.brand,'Midea');assert.deepEqual(capture.specs,[{name:'Capacidade',value:'394 L'}]);
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/discovery-core.js','utf8')});
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/discovery-reader.js','utf8')});
 assert.equal(await page.evaluate(()=>comparacelReadCondition()),'new');
 await page.evaluate(()=>{const node=document.querySelector('script[type="application/ld+json"]');const data=JSON.parse(node.textContent);data.offers.availability='https://schema.org/OutOfStock';node.textContent=JSON.stringify(data);});
 assert.equal(await page.evaluate(()=>collectProduct().price),null);
 await page.goto('https://www.magazinevoce.com.br/magazinecomparacel/busca/geladeira/');
 await page.setContent(`<article data-testid="product-card-container"><a href="${url}"><h2 data-testid="product-title">${product.name}</h2></a><p data-testid="price-value">R$ 1.999,90</p></article><article data-testid="product-card-container"><a href="${url.replace('magazinecomparacel','magazineoutraconta')}"><h2>Outra conta</h2></a><p data-testid="price-value">R$ 1.999,90</p></article>`);
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/discovery-core.js','utf8')});
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/discovery-reader.js','utf8')});
 const results=await page.evaluate(()=>comparacelReadSearch('magalu'));
 assert.equal(results.length,1);assert.equal(results[0].url,url);assert.equal(results[0].price,1999.9);
 const official=url.replace('www.magazinevoce.com.br/magazinecomparacel','www.magazineluiza.com.br');
 await page.route('https://www.magazineluiza.com.br/**',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:`<h1>${product.name}</h1><script type="application/ld+json">${JSON.stringify(product)}</script>`}));
 await page.goto('https://www.magazineluiza.com.br/busca/geladeira/');
 await page.setContent(`<article data-testid="product-card-container"><a href="${official}"><h2 data-testid="product-title">${product.name}</h2></a><p data-testid="price-value">R$ 1.999,90</p></article>`);
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/discovery-core.js','utf8')});
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/discovery-reader.js','utf8')});
 const fallbackResults=await page.evaluate(()=>comparacelReadSearch('magalu'));
 assert.equal(fallbackResults.length,1);assert.equal(fallbackResults[0].url,official);
 assert.equal(await page.evaluate(value=>comparacelDiscovery.magaluAffiliate(value),official),url);
 await page.goto(official);
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/collect.js','utf8')});
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/discovery-core.js','utf8')});
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/discovery-reader.js','utf8')});
 assert.equal((await page.evaluate(()=>collectProduct())).price,1999.9);
 assert.equal(await page.evaluate(()=>comparacelReadCondition()),'new');
 await page.setContent('<h1>500</h1><h2>Cannot read properties of undefined (reading &quot;writableEnded&quot;).</h2>');
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/collect.js','utf8')});
 for(const action of ['collectProduct','comparacelReadSearch']){
  const error=await page.evaluate(action=>{try{globalThis[action]('magalu');return null;}catch(error){return {code:error.code,message:error.message};}},action);
  assert.equal(error.code,'STORE_SERVER_ERROR');assert.match(error.message,/erro 500/);
 }
 await page.goto('https://www.magazinevoce.com.br/az-request-verify?url=produto');
 await page.addScriptTag({content:await readFile('extensions/comparacel-collector/collect.js','utf8')});
 const blocked=await page.evaluate(()=>{try{collectProduct();return '';}catch(error){return error.message;}});
 assert.match(blocked,/verificação do Magazine Luiza/);
 console.log('Magazine Luiza DOM fixtures passed: price, specs, stock, condition, storefront ownership and complete seller URL.');
}finally{await browser.close();}
