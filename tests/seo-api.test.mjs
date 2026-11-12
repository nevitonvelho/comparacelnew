import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {ServerRequest} from './helpers/http.mjs';
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const modelUrl=url(compile(await readFile('lib/admin-model.ts','utf8')));
const workbenchUrl=url(compile(await readFile('lib/seo-workbench.ts','utf8')).replace('"./admin-model"',JSON.stringify(modelUrl)));
const apiUrl=url(`export const adminHeaders={"Cache-Control":"no-store, private"};export async function requireAdministrator(request,permission){globalThis.seoCalls.push(["auth",permission]);if(!globalThis.seoAllowed)throw Object.assign(new Error("Forbidden"),{status:403});return {uid:"owner"};}export async function readAdminJson(request){return request.json();}export function adminFailure(error){return Response.json({error:error.message},{status:error.status||503});}`);
const dbUrl=url('export function getAdminDatabase(){return {collection:()=>({doc:()=>({get:async()=>({data:()=>({})})})})};}');
const serviceUrl=url(`export async function catalogSeoChecks(){return [];}export async function claimSeoAction(){globalThis.seoCalls.push(["limit"]);}export async function readSeoTarget(){globalThis.seoCalls.push(["read"]);return {page:{path:"/produto/a",fields:{},fingerprint:"fresh",active:true,products:[{id:"a"}]},context:{}};}export async function saveSeoFields(){if(globalThis.seoSaveConflict)throw Object.assign(new Error("Changed"),{status:409});globalThis.seoCalls.push(["save"]);return {path:"/produto/a"};}export async function seoHistory(){return [];}`);
const openaiUrl=url('export async function generateSeoSuggestion(){globalThis.seoCalls.push(["generate"]);return {fields:globalThis.seoGenerated||{title:"Novo título"},model:"test"};}');
const searchUrl=url('export async function querySearchConsole(){globalThis.seoCalls.push(["search"]);return {rows:[]};}');
const seoUrl=url('export const absoluteUrl=path=>"https://comparacel.com.br"+path;');
const auditUrl=url('export async function auditSeoPage(){globalThis.seoCalls.push(["audit"]);return {checks:[{id:"http",status:"pass"}]};}');
const catalogUrl=url('export function invalidateServerCatalog(){globalThis.seoCalls.push(["invalidate"]);}');
const reportUrl=url(compile(await readFile('lib/seo-report-store.ts','utf8')));
async function loadRoute(file){let source=compile(await readFile(file,'utf8'));
 for(const [key,value]of Object.entries({'@/lib/http':import.meta.resolve('./helpers/http.mjs'),'@/lib/admin-api':apiUrl,'@/lib/firebase/admin':dbUrl,'@/lib/admin-seo':serviceUrl,'@/lib/openai-seo':openaiUrl,'@/lib/search-console':searchUrl,'@/lib/seo':seoUrl,'@/lib/server-catalog':catalogUrl,'@/lib/admin-model':modelUrl,'@/lib/seo-workbench':workbenchUrl,'@/lib/seo-audit':auditUrl,'@/lib/seo-report-store':reportUrl}))source=source.replaceAll(JSON.stringify(key),JSON.stringify(value));
 return import(url(source));
}
const optimize=await loadRoute('server/api/admin/seo/optimize/route.ts');
const audit=await loadRoute('server/api/admin/seo/audit/route.ts');
const generate=await loadRoute('server/api/admin/seo/generate/route.ts');
const page=await loadRoute('server/api/admin/seo/page/route.ts');
const request=(body,method='POST')=>new ServerRequest('https://comparacel.com.br/api/admin/seo/generate',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
test('SEO API rejects unauthorized generation and publication before touching providers or data',async()=>{
 globalThis.seoAllowed=false;globalThis.seoCalls=[];
 assert.equal((await generate.POST(request({path:'/produto/a',fingerprint:'fresh'}))).status,403);
 assert.equal((await page.PATCH(request({path:'/produto/a'},'PATCH'))).status,403);
 assert.deepEqual(globalThis.seoCalls,[['auth','seo.manage'],['auth','seo.manage']]);
});
test('generating a draft does not save or invalidate any public content',async()=>{
 globalThis.seoAllowed=true;globalThis.seoCalls=[];
 const response=await generate.POST(request({path:'/produto/a',fingerprint:'fresh'}));
 assert.equal(response.status,200);assert.equal((await response.json()).fields.title,'Novo título');
 assert(!globalThis.seoCalls.some(([call])=>['save','invalidate'].includes(call)));
 assert(globalThis.seoCalls.some(([call])=>call==='limit'));
});
test('stale generation is rejected before consuming AI quota',async()=>{
 globalThis.seoAllowed=true;globalThis.seoCalls=[];
 assert.equal((await generate.POST(request({path:'/produto/a',fingerprint:'old'}))).status,409);
 assert(!globalThis.seoCalls.some(([call])=>['limit','generate'].includes(call)));
});
test('applying reviewed fields saves then invalidates public caches',async()=>{
 globalThis.seoAllowed=true;globalThis.seoCalls=[];
 assert.equal((await page.PATCH(request({path:'/produto/a',fingerprint:'fresh',fields:{}},'PATCH'))).status,200);
 assert.deepEqual(globalThis.seoCalls,[['auth','seo.manage'],['save'],['invalidate']]);
});

test('automatic correction requires auth and a fresh fingerprint before audit or AI calls',async()=>{
 globalThis.seoAllowed=false;globalThis.seoCalls=[];
 assert.equal((await optimize.POST(request({path:'/produto/a',fingerprint:'fresh'}))).status,403);
 assert.equal((await audit.POST(request({path:'/produto/a'}))).status,403);
 assert(globalThis.seoCalls.every(([call])=>call==='auth'));
 globalThis.seoAllowed=true;globalThis.seoCalls=[];
 assert.equal((await optimize.POST(request({path:'/produto/a',fingerprint:'old'}))).status,409);
 assert(!globalThis.seoCalls.some(([call])=>['audit','generate','save','limit'].includes(call)));
});
test('automatic correction applies complete content and invalidates cache only after saving',async()=>{
 globalThis.seoAllowed=true;globalThis.seoCalls=[];
 globalThis.seoGenerated={title:'Produto A: ficha técnica',metaDescription:'Descrição factual para comparar o Produto A e conferir características e informações cadastradas antes da escolha.',description:'Texto factual para orientar a comparação do produto. '.repeat(5),tags:['Produto'],focusKeyword:'Produto A',imageAlts:['Produto A'],sections:[{heading:'Características',body:'Consulte a ficha cadastrada.'}],internalLinks:[{path:'/celulares',label:'Ver celulares'}]};
 const response=await optimize.POST(request({path:'/produto/a',fingerprint:'fresh'}));
 assert.equal(response.status,200);const body=await response.json();assert.equal(body.applied,true);assert(body.beforeAudit);assert(body.editorialChecks.length>0);
 assert(globalThis.seoCalls.findIndex(([call])=>call==='save')<globalThis.seoCalls.findIndex(([call])=>call==='invalidate'));
 globalThis.seoSaveConflict=true;globalThis.seoCalls=[];
 assert.equal((await optimize.POST(request({path:'/produto/a',fingerprint:'fresh'}))).status,409);
 assert(!globalThis.seoCalls.some(([call])=>call==='invalidate'));
 globalThis.seoSaveConflict=false;globalThis.seoGenerated=undefined;
});
test('incomplete AI correction is rejected without publishing',async()=>{
 globalThis.seoAllowed=true;globalThis.seoCalls=[];
 const response=await optimize.POST(request({path:'/produto/a',fingerprint:'fresh'}));
 assert.equal(response.status,502);
 assert(!globalThis.seoCalls.some(([call])=>['save','invalidate'].includes(call)));
});

test('compact page diagnostics for batch processing still require auth and return fresh fingerprints',async()=>{
 globalThis.seoCalls=[];globalThis.seoAllowed=false;
 const request=new ServerRequest('https://comparacel.com.br/api/admin/seo/page?compact=1&path=%2Fproduto%2Fa');
 assert.equal((await page.GET(request)).status,403);
 assert.deepEqual(globalThis.seoCalls,[['auth','seo.manage']]);
 globalThis.seoCalls=[];globalThis.seoAllowed=true;
 const response=await page.GET(request);assert.equal(response.status,200);
 const body=await response.json();assert.equal(body.page.fingerprint,'fresh');assert.deepEqual(body.history,[]);assert.deepEqual(body.queries,[]);
 assert(!globalThis.seoCalls.some(([call])=>['generate','search','save'].includes(call)));
});
