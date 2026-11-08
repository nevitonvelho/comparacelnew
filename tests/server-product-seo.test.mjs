import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {moduleUrl} from './helpers/catalog-search-modules.mjs';
const dataUrl=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const longId='produto-de-referencia-com-nome-longo-para-manter-o-endereco-canonico-quando-a-oferta-estiver-indisponivel-1234';
const base={name:'Modelo de referência',brandName:'Marca',categorySlug:'celulares',isActive:true,specs:[],offers:[]};
globalThis.seoProductFixtures=new Map([[longId,base],['draft',{...base,isActive:false}],['a',{...base,mergedProductIds:['alias-a'],offers:[{id:'o',storeName:'Loja',url:'https://loja.test/a',priceCents:10000,is_available:true}]}],['b',{...base,name:'Outro modelo',offers:[{id:'p',storeName:'Loja',url:'https://loja.test/b',priceCents:20000,is_available:true}]}]]);
const database=dataUrl(`export const getAdminDatabase=()=>({
 getAll:async ref=>[{data:()=>globalThis.seoProductFixtures.get(ref.id)}],
 collection:()=>({doc:id=>({id}),where(){return this;},select(){return this;},orderBy(){return this;},limit(){return this;},startAfter(){return this;},get:async()=>({size:3,docs:[...globalThis.seoProductFixtures].filter(([,data])=>data.isActive).map(([id,data])=>({id,data:()=>data}))})
 })
});`);
async function load(file,extra={}){
 let source=ts.transpileModule(await readFile('lib/'+file+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const deps={'server-only':dataUrl(''),'@/lib/server-cache':dataUrl('export const cache=fn=>fn;export const unstable_cache=fn=>fn;export const revalidateTag=()=>{};export const revalidatePath=()=>{};'),'firebase-admin/firestore':dataUrl('export const FieldPath={documentId:()=>"__name__"};'),'./firebase/admin':database,...extra};
 for(const name of ['product-data','product-model','public-cache','product-offers','catalog-snapshot','catalog-summary'])deps['./'+name]=await moduleUrl(name);
 for(const [name,url]of Object.entries(deps))source=source.replaceAll(JSON.stringify(name),JSON.stringify(url));
 return import(dataUrl(source));
}
const reader=await load('server-product'),catalog=await load('server-catalog');
const {publicProductSlug}=await import(await moduleUrl('product-model'));
test('a public ficha survives temporary loss of all offers, but drafts remain private',async()=>{
 assert((await reader.readServerProduct(longId))?.id===longId);assert.equal(await reader.readServerProduct('draft'),null);assert.equal(await reader.readServerProduct('missing'),null);
 assert.equal((await catalog.getServerProduct(publicProductSlug(longId)))?.id,longId);
 assert(!(await catalog.getServerProducts()).some(p=>p.id===longId),'unavailable items do not reenter purchase listings');
});
test('comparison aliases resolve to canonical products and cannot compare a product with itself',async()=>{
 const pair=await catalog.getComparisonPair('alias-a-vs-b');assert.equal(pair.slug,'a-vs-b');assert.equal(pair.a.id,'a');
 assert.equal(await catalog.getComparisonPair('a-vs-alias-a'),null);
});
