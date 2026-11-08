import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('./amazon-affiliate.js',import.meta.url),'utf8');
test('prefere o link completo recém-copiado ao campo antigo do SiteStripe',async()=>{
 const href='https://www.amazon.com.br/dp/B0F5X5GYK3';
 const old=href+'?tag=comparacel-20&linkId=old';
 const fresh=href+'?tag=comparacel06-20&linkId=new';
 const visible={getClientRects:()=>[1]};
 const field={...visible,value:old};
 const radio={...visible,labels:[{textContent:'Link completo'}],checked:true};
 let copies=0;
 const navigator={clipboard:{writeText:async()=>{}}};
 const button={...visible,textContent:'Copiar link de associado',click(){copies++;navigator.clipboard.writeText(fresh);}};
 const panel={...visible,id:'amzn-ss-popover',querySelectorAll(selector){return selector.includes('radio')?[radio]:selector.startsWith('button')?[button]:[field];}};
 const document={querySelector:selector=>/aod-|all-offers/.test(selector)?null:panel,querySelectorAll:()=>[panel],addEventListener(){},removeEventListener(){}};
 const context={document,navigator,location:{href,hostname:'www.amazon.com.br'},URL,Date,setTimeout:fn=>fn()};
 vm.runInNewContext(source,context);
 assert.equal(await context.comprarJogoGetAmazonAffiliateLink(href),fresh);
 assert.equal(copies,1);
});

test('não aceita copiar um link da tag antiga, mesmo com ASIN e formato corretos',async()=>{
 const href='https://www.amazon.com.br/dp/B0HKTSBGK4';
 const visible={getClientRects:()=>[1]};
 let now=0;
 const navigator={clipboard:{writeText:async()=>{}}};
 const radio={labels:[{textContent:'Link completo'}],checked:true};
 const copy={...visible,textContent:'Copiar link de associado',click(){navigator.clipboard.writeText(href+'?tag=comparacel-20&linkId=old');}};
 const panel={...visible,id:'amzn-ss-popover',querySelectorAll(selector){return selector.includes('radio')?[radio]:selector.startsWith('button')?[copy]:[];}};
 const context={document:{querySelector:selector=>/aod-|all-offers/.test(selector)?null:panel,querySelectorAll:()=>[panel],addEventListener(){},removeEventListener(){}},navigator,location:{hostname:'www.amazon.com.br',href},URL,Date:{now:()=>now},setTimeout:fn=>{now+=250;fn();}};
 vm.runInNewContext(source,context);
 await assert.rejects(context.comprarJogoGetAmazonAffiliateLink(href),/tag exigida é comparacel06-20/);
});

test('copies a full link even when the current SiteStripe has no format radios',async()=>{
 const href='https://www.amazon.com.br/dp/B0F5X5GYK3',fresh=href+'?tag=comparacel06-20';
 const visible={getClientRects:()=>[1]},navigator={clipboard:{writeText:async()=>{}}};let copies=0;
 const copy={...visible,textContent:'Copiar link de associado',click(){copies++;navigator.clipboard.writeText(fresh);}};
 const panel={...visible,id:'amzn-ss-popover',querySelectorAll:selector=>selector.includes('radio')?[]:selector.startsWith('button')?[copy]:[]};
 const context={document:{querySelector:selector=>/aod-|all-offers/.test(selector)?null:panel,querySelectorAll:()=>[panel],addEventListener(){},removeEventListener(){}},navigator,location:{href,hostname:'www.amazon.com.br'},URL,Date,setTimeout:fn=>fn()};
 vm.runInNewContext(source,context);
 assert.equal(await context.comprarJogoGetAmazonAffiliateLink(href),fresh);assert.equal(copies,1);
});

test('waits for the SiteStripe after product price is already visible',async()=>{
 const href='https://www.amazon.com.br/dp/B0F5X5GYK3',fresh=href+'?tag=comparacel06-20';let now=0;
 const visible={getClientRects:()=>now>=750?[1]:[]};
 const panel={...visible,id:'amzn-ss-popover',querySelectorAll:selector=>selector.includes('radio')||selector.startsWith('button')?[]:[{...visible,value:fresh}]};
 const context={document:{querySelector:selector=>/aod-|all-offers/.test(selector)?null:now>=750?panel:null,querySelectorAll:()=>[panel],addEventListener(){},removeEventListener(){}},navigator:{clipboard:{writeText:async()=>{}}},location:{href,hostname:'www.amazon.com.br'},URL,Date:{now:()=>now},setTimeout:fn=>{now+=250;fn();}};
 vm.runInNewContext(source,context);
 assert.equal(await context.comprarJogoGetAmazonAffiliateLink(href),fresh);assert(now>=750);
});
