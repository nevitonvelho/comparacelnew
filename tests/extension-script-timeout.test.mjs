import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../extensions/comparacel-collector/discovery.js',import.meta.url),'utf8');
const code=source.slice(source.indexOf('async function boundedScript('),source.indexOf('async function task('));
test('leitura que nunca responde expira e libera a próxima operação',async()=>{
 const context={setTimeout,clearTimeout,chrome:{scripting:{executeScript:async()=>[]}}};vm.createContext(context);vm.runInContext(code,context);
 await assert.rejects(context.boundedScript(()=>new Promise(()=>{}),10,'Leitura'),error=>error.code==='SCRIPT_TIMEOUT');
 assert.equal(await context.boundedScript(()=>Promise.resolve('seguinte'),50,'Leitura'),'seguinte');
});
test('captura de afiliado recebe prazo maior e leitura normal continua limitada',async()=>{
 const limits=[];const context={setTimeout,clearTimeout,chrome:{scripting:{executeScript:async request=>request.files?[]:[{result:{data:'ok'}}]}}};vm.createContext(context);vm.runInContext(code,context);
 context.boundedScript=async(operation,limit)=>{limits.push(limit);return operation();};
 assert.equal(await context.execute(1,['collect.js'],'collectProduct'),'ok');
 assert.equal(await context.execute(1,['affiliate.js'],'comprarJogoGetAffiliateLink'),'ok');
 assert.deepEqual(limits,[15000,30000,15000,75000]);
});
