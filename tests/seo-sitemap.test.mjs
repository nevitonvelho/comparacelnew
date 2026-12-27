import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {moduleUrl} from './helpers/catalog-search-modules.mjs';
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
let source=compile(await readFile('lib/public-sitemap.ts','utf8'));
source=source.replaceAll(JSON.stringify('@/lib/comparison-quality'),JSON.stringify(await moduleUrl('comparison-quality')));
source=source.replaceAll(JSON.stringify('@/lib/category-landing'),JSON.stringify(await moduleUrl('category-landing')));
const modules={
 '@/lib/story-store':'export async function listStories(){return [];}',
 '@/lib/blog-store':'export async function listBlogPosts(){return [{slug:"guia-de-compra",updatedAt:"2026-10-22T12:00:00.000Z"}];}',
 '@/lib/institutional':'export const institutionalPages=[];',
 '@/lib/server-public-data':'export async function getServerCategorySettings(){return {categories:[{id:"celulares"},{id:"celulares"},{id:"vazia"},{id:"notebooks"}]};}',
 '@/lib/server-cache':'export const unstable_cache=fn=>fn;',
 '@/lib/product-indexing':'export const MIN_BRAND_PRODUCTS=1;export const brandSearchable=slug=>slug!=="generico";export const productIndexable=(product,paths)=>paths===null||paths.has("/produto/"+product.id);',
 '@/lib/search-visibility':'export const readSearchPaths=async()=>globalThis.sitemapSearchPaths ?? null;',
 '@/lib/public-cache':'export const publicCacheOptions={};',
 '@/lib/firebase/admin':'export function getAdminDatabase(){return {collection:name=>({limit:()=>({get:async()=>({docs:name==="seoPages"?[{data:()=>({path:"/comparar/a-vs-b"})},{data:()=>({path:"/comparar/a-vs-missing"})}]:[]})})})};}',
 '@/lib/server-catalog':'export async function getServerProducts(){return ["a","b"].map((id,index)=>({id,name:id,category:"celulares",brand:"Marca",specs:[{slug:"tela",key:"tela",name:"Tela",group:"Tela",order:0,display:String(index+5)},{slug:"bateria",key:"bateria",name:"Bateria",group:"Bateria",order:1,display:"5000 mAh"}]})).concat(Array.from({length:23},(_,i)=>({id:"extra-"+i,name:"Extra "+i,category:"celulares",specs:[]})),Array.from({length:24},(_,i)=>({id:"notebook-"+i,name:"Notebook "+i,category:"notebooks",specs:[]})));}export async function getServerBrands(){return [];}',
 '@/lib/product-model':'export const publicProductSlug=id=>id;export const comparisonSlug=ids=>[...ids].sort().join("-vs-");',
 '@/lib/seo':'export const absoluteUrl=path=>"https://comparacel.com.br"+path;export const productModifiedAt=()=>undefined;'
};
for(const [key,value]of Object.entries(modules))source=source.replaceAll(JSON.stringify(key),JSON.stringify(url(value)));
const {default:sitemap}=await import(url(source));
test('saved SEO comparisons enter sitemap even without comparison activity and invalid pairs stay excluded',async()=>{
 const entries=await sitemap();
 assert(entries.some(entry=>entry.url==='https://comparacel.com.br/comparar/a-vs-b'));
 assert(!entries.some(entry=>entry.url.includes('missing')));
});
test('the main sitemap keeps the blog entrance and leaves the articles to WordPress',async()=>{
 const entries=await sitemap();
 assert(entries.some(entry=>entry.url==='https://comparacel.com.br/blog'));
 assert(entries.some(entry=>entry.url==='https://comparacel.com.br/blog/sobre'));
 assert(!entries.some(entry=>entry.url==='https://comparacel.com.br/blog/guia-de-compra'));
});

test('category sitemap uses listing page size, includes the remainder and avoids empty or duplicate pages',async()=>{
 const entries=await sitemap();
 const paths=entries.map(entry=>new URL(entry.url).pathname);
 assert.equal(paths.filter(path=>path==='/celulares').length,1);
 assert.equal(paths.filter(path=>path==='/celulares/pagina/2').length,1);
 assert(!paths.includes('/celulares/pagina/3'));
 assert(!paths.includes('/celulares/pagina/1'));
 assert(paths.includes('/notebooks'));
 assert(!paths.includes('/notebooks/pagina/2'));
 assert(!paths.includes('/vazia'));
});

test('without search data every product stays; with it single-store pages without impressions leave the sitemap',async()=>{
 globalThis.sitemapSearchPaths=null;
 let paths=(await sitemap()).map(entry=>new URL(entry.url).pathname);
 assert(paths.includes('/produto/a')&&paths.includes('/produto/b'));
 globalThis.sitemapSearchPaths=new Set(['/produto/a']);
 paths=(await sitemap()).map(entry=>new URL(entry.url).pathname);
 assert(paths.includes('/produto/a'));assert(!paths.includes('/produto/b'));
 globalThis.sitemapSearchPaths=null;
});
