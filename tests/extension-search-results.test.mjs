import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
const base=new URL('../extensions/comparacel-collector/',import.meta.url);
test('resultados distinguem busca, link confirmado e produto sem nenhum link',async()=>{
 const source=await readFile(new URL('discovery.js',base),'utf8');const context={queueScope:()=> 'missing',marketplaces:['mercado-livre','amazon'],storeName:x=>x,core:{missingAffiliateStores:p=>p.missing},state:{groups:[]}};vm.createContext(context);vm.runInContext(source.slice(source.indexOf('function searchOutcome('),source.indexOf('async function save(')),context);
 const p={id:'one',product_name:'Produto',missing:['amazon']};const batch={current:'one',jobs:{'one:amazon':{status:'analysing'}}};
 let result=context.searchOutcome(batch,p);assert.deepEqual(Array.from(result.stores,x=>x.status),['found','searching']);
 result=context.searchOutcome(batch,p,true);assert.deepEqual(Array.from(result.stores,x=>x.status),['found','missing']);
 context.state.groups=[p,{id:'two',product_name:'Outro',missing:['amazon','mercado-livre']}];batch.completion={one:{checkedAt:'2026-10-26T10:00:00Z'},two:{checkedAt:'2026-10-26T11:00:00Z'}};
 const summary=context.searchResults(batch);assert.equal(summary.found,1);assert.equal(summary.missing,1);assert.equal(summary.recent[0].id,'two');
});
