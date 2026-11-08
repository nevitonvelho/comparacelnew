import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {dataUrl,moduleUrl} from './helpers/catalog-search-modules.mjs';
globalThis.batchSearchTest={running:0,peak:0,unavailable:false};
let source=ts.transpileModule(await readFile('lib/catalog-search-batch.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/import ["']server-only["'];/g,'');
const deps={
 './admin-model':await moduleUrl('admin-model'),
 './catalog-curation':dataUrl(`export const curateCatalogProduct=()=>({eligible:true});`),
 './catalog-search-model':dataUrl(`export const searchProduct=(id)=>({identity:{id}});`),
 './catalog-search':dataUrl(`export async function catalogIdentityCandidates(_db,identity){const state=globalThis.batchSearchTest;state.running++;state.peak=Math.max(state.peak,state.running);await new Promise(r=>setTimeout(r,3));state.running--;return state.unavailable?null:[{id:'target',decision:{relation:'same'}},{id:'similar',decision:{relation:'similar'}},{id:'variant',decision:{relation:'different'}}];}`),
};
for(const [name,url]of Object.entries(deps))source=source.replaceAll(JSON.stringify(name),JSON.stringify(url)).replaceAll("'"+name+"'",JSON.stringify(url));
const {analyzeCatalogBatch}=await import(dataUrl(source));
const db={doc:path=>({id:path.split('/').at(-1)}),getAll:async(...refs)=>refs.filter(r=>r.id).map(r=>({id:r.id,data:()=>r.id==='archived'?{mergedInto:'target'}:{name:r.id}}))};
test('batch bounds input and concurrency, omits archives and incompatible variants, and preserves retry on outage',async()=>{
 for(const input of [null,[],Array(11).fill('valid'),['bad/path']])await assert.rejects(analyzeCatalogBatch(db,input));
 const result=await analyzeCatalogBatch(db,['one','two','three','one','archived']);
 assert.equal(result.processed,4);assert.equal(result.results.length,3);assert.equal(globalThis.batchSearchTest.peak,2);
 assert(result.results.every(row=>row.candidates.length===2&&row.candidates.every(c=>c.decision.relation!=='different')));
 globalThis.batchSearchTest.unavailable=true;await assert.rejects(analyzeCatalogBatch(db,['one']),/Busca indisponível/);
});
