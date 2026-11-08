import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const dataUrl=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
let invalidations=0;
globalThis.comparacelCacheInvalidation=()=>{invalidations++;};
let source=ts.transpileModule(await readFile('server/api/internal/catalog-cache/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
source=source.replaceAll("'@/lib/http'",JSON.stringify(dataUrl('export const ServerResponse=Response;'))).replaceAll("'@/lib/server-catalog'",JSON.stringify(dataUrl('export const invalidateServerCatalog=()=>globalThis.comparacelCacheInvalidation();')));
const {POST}=await import(dataUrl(source));
const request=value=>new Request('https://comparacel.com.br/api/internal/catalog-cache',{method:'POST',headers:value?{Authorization:'Bearer '+value}:{}});
test('cache refresh accepts only the dedicated service credential and never user sessions',async()=>{
 const previous=process.env.ADMIN_CACHE_TOKEN;try{
 delete process.env.ADMIN_CACHE_TOKEN;assert.equal((await POST(request())).status,401);
 process.env.ADMIN_CACHE_TOKEN='x'.repeat(48);assert.equal((await POST(request())).status,401);assert.equal((await POST(request('wrong'))).status,401);assert.equal((await POST(request('y'.repeat(48)))).status,401);assert.equal(invalidations,0);
 const response=await POST(request('x'.repeat(48)));assert.equal(response.status,200);assert.equal(invalidations,1);assert.deepEqual(await response.json(),{updated:true});
 }finally{if(previous===undefined)delete process.env.ADMIN_CACHE_TOKEN;else process.env.ADMIN_CACHE_TOKEN=previous;delete globalThis.comparacelCacheInvalidation;}
});
