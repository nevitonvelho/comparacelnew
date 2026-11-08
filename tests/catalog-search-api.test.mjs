import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {ServerRequest} from './helpers/http.mjs';
import {moduleUrl,dataUrl} from './helpers/catalog-search-modules.mjs';
const adminUrl=await moduleUrl('admin-model');
globalThis.searchApiTest={permissions:['products.view'],administrator:false,calls:[],writes:0};
const auth=dataUrl(`import {AdminError} from ${JSON.stringify(adminUrl)};export const adminHeaders={'Cache-Control':'no-store'};export async function requireAdministrator(_request,permission){const state=globalThis.searchApiTest;state.calls.push(permission);if(!state.permissions.includes(permission) && !(permission==='users.manage' && state.administrator))throw new AdminError('Sem permissão',403);return {uid:'reviewer'};}export async function readAdminJson(request){return request.json();}export function adminFailure(error){return Response.json({error:error.message},{status:error.status || 503});}`);
const deps={
 '@/lib/http':import.meta.resolve('./helpers/http.mjs'),
 '@/lib/admin-api':auth,'@/lib/admin-model':adminUrl,
 '@/lib/firebase/admin':dataUrl(`export function getAdminDatabase(){return {doc:path=>({get:async()=>({id:path.split('/').at(-1),exists:true,data:()=>({name:'Samsung Galaxy S25',categorySlug:'celulares',brandName:'Samsung'})})})};}`),
 '@/lib/opensearch':dataUrl(`export const openSearchConfigured=()=>true;export const openSearchIndex=()=>"test";export const openSearchRequest=async()=>({count:42});`),
 '@/lib/catalog-search':dataUrl(`export async function catalogIdentityCandidates(){return [];}export async function rebuildCatalogSearch(){globalThis.searchApiTest.writes++;return {indexed:42};}`),
 '@/lib/catalog-search-batch':dataUrl(`export async function analyzeCatalogBatch(_db,ids){return {processed:ids.length,results:[]};}`),
 '@/lib/catalog-search-model':await moduleUrl('catalog-search-model'),
 '@/lib/catalog-product-merge':dataUrl(`export async function mergeCatalogProducts(){globalThis.searchApiTest.writes++;return {id:'target'};}export function previewProductMerge(){return {canMerge:true};}`),
 '@/lib/catalog-search-sync':dataUrl(`export const withCatalogSearchLease=async(_db,fn)=>fn();export async function flushCatalogSearchQueue(){return {updated:0};}`),
 '@/lib/server-catalog':dataUrl(`export function invalidateServerCatalog(){}`),
};
let source=ts.transpileModule(await readFile('server/api/admin/catalog-search/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
for(const [name,url]of Object.entries(deps))source=source.replaceAll(JSON.stringify(name),JSON.stringify(url)).replaceAll("'"+name+"'",JSON.stringify(url));
const {GET,POST}=await import(dataUrl(source));
const request=body=>new ServerRequest('https://comparacel.com.br/api/admin/catalog-search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
test('status is private; rebuild requires administrator and merge requires both editing and deletion permissions',async()=>{
 const state=globalThis.searchApiTest;
 state.permissions=[];assert.equal((await GET(new ServerRequest('https://comparacel.com.br/api/admin/catalog-search'))).status,403);
 state.permissions=['products.view'];assert.equal((await GET(new ServerRequest('https://comparacel.com.br/api/admin/catalog-search'))).status,200);
 assert.equal((await POST(request({action:'rebuild'}))).status,403);assert.equal(state.writes,0);
 assert.equal((await POST(request({action:'batch',productIds:['source','target']}))).status,200);assert.equal(state.writes,0);
 state.permissions.push('products.edit');assert.equal((await POST(request({action:'merge',sourceId:'source',targetId:'target'}))).status,403);assert.equal(state.writes,0);
 state.permissions.push('products.delete');assert.equal((await POST(request({action:'merge',sourceId:'source',targetId:'target'}))).status,200);assert.equal(state.writes,1);
 state.administrator=true;assert.equal((await POST(request({action:'rebuild'}))).status,200);assert.equal(state.writes,2);
 assert.equal((await POST(request(null))).status,400);
});
