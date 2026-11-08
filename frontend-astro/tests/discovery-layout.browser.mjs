import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';import packaged from '@sparticuz/chromium';
import {startPreview} from './preview.mjs';
const origin=process.env.PUBLIC_ORIGIN||'http://127.0.0.1:14321';
const preview=process.env.PUBLIC_ORIGIN?null:await startPreview();
const output=new URL('../../reports/discovery-layout/',import.meta.url);await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:await packaged.executablePath(),headless:true,args:packaged.args});
const errors=[],checks=[];
try{
 const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.route(/googletagmanager|googlesyndication|google-analytics|doubleclick/,route=>route.abort());
 await page.goto(origin+'/comunidade',{waitUntil:'domcontentloaded'});
 const comparison=await page.locator('.pair-open').first().getAttribute('href');assert.ok(comparison);
 for(const path of ['/blog','/comunidade',comparison,'/mais-acessados']){
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:1000});await page.goto(origin+path,{waitUntil:'domcontentloaded'});await page.locator('main h1').waitFor();
   await page.waitForTimeout(600);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'overflow '+path+' '+width);
   assert.equal(await page.locator('main h1').count(),1);
   await page.screenshot({path:new URL(path.split('/')[1]+'-'+width+'.png',output).pathname});checks.push({path,width,overflow:false});
  }
 }
 if(preview){
 await page.goto(origin+'/blog',{waitUntil:'domcontentloaded'});await page.locator('#guide-search').fill('inexistente-xyz');await page.locator('.guide-search button').click();await page.getByText('Nenhum artigo encontrado. Tente outro termo.').waitFor();await page.getByRole('button',{name:'Limpar busca'}).click();assert.ok(await page.locator('.guide-card').count());
 await page.goto(origin+comparison,{waitUntil:'domcontentloaded'});await page.getByLabel('Só diferenças').check();assert.ok(await page.locator('.detail-table').count());assert.ok(await page.locator('[data-affiliate-link]').count());
 }
 assert.deepEqual(errors,[]);await writeFile(new URL(preview?'validation.json':'production.json',output),JSON.stringify({origin,checks,errors},null,2));console.log(JSON.stringify({origin,checks,errors}));
}finally{await browser.close();await preview?.close();}
