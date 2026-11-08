import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';
import packaged from '@sparticuz/chromium';
import {startPreview} from './preview.mjs';

const preview=await startPreview();
const html=await (await preview.get('/catalogo')).text();
const island=html.indexOf('component-url="/_astro/PageRouter');
assert.ok(island>0,'SSR PageRouter island');
const split=html.lastIndexOf('<astro-island',island)+100;
assert.ok(html.indexOf('data-page-loading-shell')<split,'skeleton must precede serialized page props');
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve;});return {promise,release};};
let headers=gate(),content=gate();headers.release();
const proxy=createServer(async(req,res)=>{
 try{
  if(req.url.startsWith('/catalogo')){
   const headGate=headers,bodyGate=content;await headGate.promise;
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
   res.write(html.slice(0,split));await bodyGate.promise;res.end(html.slice(split));return;
  }
  const upstream=await preview.get(req.url);
  res.writeHead(upstream.status,{'Content-Type':upstream.headers.get('content-type')||'text/plain'});
  res.end(Buffer.from(await upstream.arrayBuffer()));
 }catch{res.writeHead(502);res.end();}
});
proxy.listen(0,'127.0.0.1');await once(proxy,'listening');
const origin=`http://127.0.0.1:${proxy.address().port}`;
const output=new URL('../../reports/page-loading/',import.meta.url);await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:await packaged.executablePath(),headless:true,args:packaged.args.filter(arg=>arg!=='--disable-web-security')});
const errors=[],checks=[];
try{
 const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:1000});
  headers=gate();headers.release();content=gate();
  const navigation=page.goto(origin+'/catalogo?stream=1',{waitUntil:'domcontentloaded'});
  await expect(page.locator('[data-page-loading-shell]')).toBeVisible();
  await expect(page.locator('main#conteudo')).toHaveCount(0);
  assert.ok(await page.locator('[data-page-loading-shell] .skeleton').count()>20);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.screenshot({path:new URL(`streaming-${width}.png`,output).pathname});
  content.release();await navigation;
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.locator('[data-page-loading-shell]')).toBeHidden();
  await page.waitForFunction(()=>[...document.querySelectorAll('astro-island')].every(island=>!island.hasAttribute('ssr')));
  await page.waitForLoadState('load');
  // Hold even the next response headers: the existing document must show it too.
  headers=gate();content=gate();
  const pending=await page.evaluate(()=>{
   document.querySelector('.main-navigation a[href="/catalogo"]').click();
   return {state:document.documentElement.dataset.pageLoading,skeletonVisible:document.querySelector('[data-page-loading-shell]').getBoundingClientRect().height>0,mainHidden:getComputedStyle(document.querySelector('main#conteudo')).display==='none'};
  });
  assert.deepEqual(pending,{state:'navigation',skeletonVisible:true,mainHidden:true});
  headers.release();
  await page.waitForURL(origin+'/catalogo',{waitUntil:'commit'});
  await expect(page.locator('[data-page-loading-shell]')).toBeVisible();
  await page.screenshot({path:new URL(`navigation-${width}.png`,output).pathname});
  content.release();
  await page.waitForLoadState('load');
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.locator('[data-page-loading-shell]')).toBeHidden();
  await page.waitForFunction(()=>[...document.querySelectorAll('astro-island')].every(island=>!island.hasAttribute('ssr')));
  await page.evaluate(()=>{document.documentElement.dataset.pageLoading='navigation';window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));});
  await expect(page.locator('html')).not.toHaveAttribute('data-page-loading','navigation');
  const hashState=await page.evaluate(()=>{document.querySelector('.skip-link').click();return document.documentElement.dataset.pageLoading;});
  assert.equal(hashState,undefined,'same-page anchors must not hide content');
  headers=gate();content=gate();
  const searchPending=await page.evaluate(()=>{
   const form=document.querySelector('form.search-bar');form.querySelector('input').value='Modelo';form.requestSubmit();
   return document.documentElement.dataset.pageLoading;
  });
  assert.equal(searchPending,'navigation');
  headers.release();content.release();
  await page.waitForURL(origin+'/catalogo?q=Modelo',{waitUntil:'load'});
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.locator('[data-page-loading-shell]')).toBeHidden();
  checks.push({width,partialHtml:true,beforeResponse:true,readyContent:true,historyRestore:true,searchSubmit:true,hashLinks:true});
  console.log(JSON.stringify(checks.at(-1)));
 }
 // Initial streaming also works without client JavaScript.
 const noScript=await browser.newPage({javaScriptEnabled:false});
 headers=gate();headers.release();content=gate();
 const navigation=noScript.goto(origin+'/catalogo?nojs=1',{waitUntil:'domcontentloaded'});
 await expect(noScript.locator('[data-page-loading-shell]')).toBeVisible();
 content.release();await navigation;
 await expect(noScript.locator('main h1')).toBeVisible();
 await expect(noScript.locator('[data-page-loading-shell]')).toBeHidden();
 assert.deepEqual(errors,[]);
 await writeFile(new URL('validation.json',output),JSON.stringify({status:'passed',checks,noJavaScript:true,errors},null,2));
}finally{headers.release();content.release();await browser.close();proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve));await preview.close();}
