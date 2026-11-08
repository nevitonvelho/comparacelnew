import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import packaged from '@sparticuz/chromium';
import {startPreview} from './preview.mjs';
const preview=process.env.PUBLIC_ORIGIN?null:await startPreview();
const origin=process.env.PUBLIC_ORIGIN||'http://127.0.0.1:14321';
const browser=await chromium.launch({executablePath:await packaged.executablePath(),headless:true,args:packaged.args});
const output=new URL('../../reports/popular-layout/',import.meta.url);await mkdir(output,{recursive:true});
const checks=[],errors=[];
try{const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.route(/googletagmanager|googlesyndication|google-analytics|doubleclick/,r=>r.abort());
 for(const width of [1769,1440,1200,768,390,320]){
 await page.setViewportSize({width,height:1000});await page.goto(origin+'/mais-acessados',{waitUntil:'networkidle'});
 await page.locator('.popular-page h1').waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'overflow '+width);
 assert.equal(await page.locator('footer').count(),1);
 await page.screenshot({path:new URL('ranking-'+width+'.png',output).pathname});
 await page.locator('footer').screenshot({path:new URL('footer-'+width+'.png',output).pathname});
 checks.push({width,overflow:false,cards:await page.locator('.popular-grid article').count()});
 }
 if(preview){await page.locator('#ranking-search').fill('inexistente-xyz');await page.getByText('Nenhum produto encontrado. Experimente outra categoria ou busca.').waitFor();await page.locator('#ranking-search').fill('');assert.equal(await page.locator('.popular-grid article').count(),4);}
 assert.deepEqual(errors,[]);await writeFile(new URL(process.env.PUBLIC_ORIGIN?'production.json':'validation.json',output),JSON.stringify({origin,checks,errors},null,2));console.log(JSON.stringify({origin,checks,errors}));
}finally{await browser.close();await preview?.close();}
