import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const url=source=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64');
const model=url(await readFile('lib/product-model.ts','utf8'));
const middleware=(await readFile('frontend-astro/src/middleware.ts','utf8')).replace("import { defineMiddleware } from 'astro:middleware';",'const defineMiddleware = handler => handler;').replace("'../../lib/product-model'",JSON.stringify(model)).replace('import.meta.env.PREVIEW_MODE', '"true"');
const {onRequest}=await import(url(middleware));
const proxy=async request=>onRequest({url:request.urlInfo,request,redirect:(location,status)=>({status,headers:{Location:new URL(location,'https://comparacel.com.br').href}})},()=>({next:true,headers:new Headers()}));
test('long product URLs redirect before rendering, preserving query without exposing an internal host',async()=>{
 const id='cafeteira-eletrica-electrolux-inox-filtro-permanente-removivel-capacidade-15l-38-xicaras-funcao-timer-ecm30-127v';
 const result=await proxy({method:'GET',urlInfo:new URL('http://127.0.0.1:3000/produto/'+id+'?utm_source=teste')});
 assert.equal(result.status,308);assert(result.headers.Location.startsWith('https://comparacel.com.br/produto/'));assert(result.headers.Location.endsWith('?utm_source=teste'));assert(!result.headers.Location.includes('127.0.0.1'));
 assert.equal((await proxy({method:'GET',urlInfo:new URL(result.headers.Location)})).next,true);
});
test('short paths and non-GET actions are left untouched',async()=>{
 for(const method of ['GET','POST'])assert.equal((await proxy({method,urlInfo:new URL('https://comparacel.com.br/produto/jbl-wave-beam-2')})).next,true);
});


test('reverse comparisons redirect before HTML streaming and preserve tracking parameters',async()=>{
 const result=await proxy({method:'GET',urlInfo:new URL('http://127.0.0.1:3000/comparar/z-model-vs-a-model?utm_source=test')});
 assert.equal(result.status,308);assert.equal(result.headers.Location,'https://comparacel.com.br/comparar/a-model-vs-z-model?utm_source=test');
 assert.equal((await proxy({method:'HEAD',urlInfo:new URL('https://comparacel.com.br/comparar/a-model-vs-z-model')})).next,true);
});


test('query pagination preserves existing cellular URLs through a canonical redirect',async()=>{
 const result=await proxy({method:'GET',urlInfo:new URL('http://127.0.0.1:3000/celulares?page=2&utm_source=test')});
 assert.equal(result.status,308);assert.equal(result.headers.Location,'https://comparacel.com.br/celulares/pagina/2?utm_source=test');
 const first=await proxy({method:'GET',urlInfo:new URL('https://comparacel.com.br/celulares?page=1')});assert.equal(first.headers.Location,'https://comparacel.com.br/celulares');
});
