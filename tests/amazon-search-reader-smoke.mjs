import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import packaged from '@sparticuz/chromium';
packaged.setGraphicsMode=false;
const browser=await chromium.launch({args:packaged.args,executablePath:await packaged.executablePath(),headless:true});
try {
 const page=await browser.newPage();
 const title='Geladeira Brastemp Frost Free 385 Litros Duplex Branca BRM46MB';
 const card=(id,name,href,extra='')=>`<div data-component-type="s-search-result" data-asin="${id}"><a class="a-link-normal" href="${href}"><h2>${name}</h2></a><span class="a-price"><span class="a-offscreen">R$ 2.564,05</span></span>${extra}</div>`;
 await page.route('https://www.amazon.com.br/**',r=>r.fulfill({contentType:'text/html',body:'<h1>Resultados</h1>'+card('B0GFB8M9MZ',title+' 220V','/sspa/click?url=%2Fdp%2FB0GFB8M9MZ','Novo e usado: veja todas as ofertas')+card('B0GFB1RG8B',title+' 110V','/dp/B0GFB1RG8B')+card('B012345678','Geladeira Brastemp BRM62AB 512 Litros','/dp/B012345678')+card('B012345679',title+' Usada','/dp/B012345679')+card('B012345670',title,'/sspa/click?url=https%3A%2F%2Fevil.test%2Fdp%2FB012345670')}));
 await page.goto('https://www.amazon.com.br/s?k='+encodeURIComponent(title));
 for(const name of ['discovery-core.js','discovery-reader.js'])await page.addScriptTag({content:await readFile('extensions/comparacel-collector/'+name,'utf8')});
 const rows=await page.evaluate(()=>comparacelReadSearch('amazon'));
 assert.equal(rows.length,3);
 assert(rows.some(r=>r.url==='https://www.amazon.com.br/dp/B0GFB8M9MZ'));
 assert(rows.every(r=>!r.title.includes('Usada')&&!r.url.includes('evil.test')));
 const ranked=await page.evaluate(title=>comparacelDiscovery.automaticCandidates(comparacelReadSearch('amazon'),{product_name:title}),title);
 assert(ranked[0].title.includes('BRM46MB'));
 assert(ranked[1].title.includes('BRM46MB'));
 const optional=await page.evaluate(()=>{
  const core=comparacelDiscovery;
  return [core.offerCandidate('Liquidificador Arno LN50 Vermelho 220V',{product_name:'Liquidificador Arno LN50'}),core.offerCandidate('Samsung Galaxy S25 256GB Azul',{product_name:'Samsung Galaxy S25'}),core.offerCandidate('Liquidificador Arno LN50 Preto 220V',{product_name:'Liquidificador Arno LN50 Preto 127V'})];
 });
 assert.deepEqual(optional,[true,true,false]);
 console.log('Amazon search reader passed: sponsored results resolve to canonical product links, generic used-offer text does not hide new listings, wrong models rank lower, unspecified variants accepted and explicit conflicts refused.');
}finally{await browser.close();}
