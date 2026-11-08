import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const model=url(compile(await readFile('lib/admin-model.ts','utf8')));
const workbench=url(compile(await readFile('lib/seo-workbench.ts','utf8')).replace('"./admin-model"',JSON.stringify(model)));
const seo=url('export const siteUrl="https://comparacel.com.br";export const absoluteUrl=path=>siteUrl+path;');
const source=compile(await readFile('lib/seo-audit.ts','utf8')).replace('import "server-only";','').replace('"cheerio"',JSON.stringify(import.meta.resolve('cheerio'))).replace('"./seo"',JSON.stringify(seo)).replace('"./seo-workbench"',JSON.stringify(workbench));
const {analyzeSeoHtml,auditSeoPage}=await import(url(source));
const html=`<!doctype html><html><head><title>Produto A: ficha técnica | Comparacel</title><meta name="description" content="${'Descrição específica para comparar este produto com outras opções cadastradas e conferir as características.'}"><link rel="canonical" href="https://comparacel.com.br/produto/a"><meta property="og:title" content="Produto A"><meta property="og:image" content="https://comparacel.com.br/a.webp"><meta name="twitter:card" content="summary_large_image"></head><body><main><h1>Produto A</h1><h2>Características</h2><img alt="Produto A" src="/a.webp" srcset="/a.webp 400w" sizes="100vw"><a href="/produto/b">Produto B</a></main><script type="application/ld+json">{"@graph":[{"@type":"Product"},{"@type":"BreadcrumbList"}]}</script></body></html>`;
test('HTML audit inspects actual metadata, headings, responsive images and nested JSON-LD',()=>{
 const checks=analyzeSeoHtml(html,'/produto/a',200,new Headers(),120);
 for(const id of ['http','title','meta','canonical','indexable','h1','sections','alt','responsive','links','schema','social']) assert.equal(checks.find(c=>c.id===id).status,'pass',id);
 assert.equal(checks.find(c=>c.id==='speed').status,'unknown');
});
test('audit reports missing content, noindex header, wrong canonical and malformed schema without marking success',()=>{
 const checks=analyzeSeoHtml(html.replace('href="https://comparacel.com.br/produto/a"','href="https://evil.test/a"').replace('alt="Produto A"','alt=""').replace('{"@graph"','broken{"@graph"'),'/produto/a',200,new Headers({'x-robots-tag':'noindex'}),1);
 for(const id of ['canonical','indexable','alt','schema']) assert.equal(checks.find(c=>c.id===id).status,'issue',id);
 assert.equal(analyzeSeoHtml('', '/produto/a',404,new Headers(),0).length,1);
 assert.equal(analyzeSeoHtml('<title>Loading</title>', '/produto/a',200,new Headers(),0).find(c=>c.id==='render').status,'issue');
});
test('public auditor confines requests to configured origin, samples internal links and checks sitemap coverage',async()=>{
 const original=globalThis.fetch; const calls=[];
 try {
 globalThis.fetch=async(endpoint,options)=>{calls.push([endpoint,options]);if(endpoint.endsWith('/robots.txt'))return new Response('User-agent: *\nDisallow: /admin\n');if(endpoint.endsWith('/sitemap.xml'))return new Response('<urlset><url><loc>https://comparacel.com.br/produto/a</loc></url></urlset>');if(options.method==='HEAD')return new Response(null,{status:404});return new Response(html.replace('</main>','<a href="https://evil.test/produto/x">Externo</a></main>'));};
 const audit=await auditSeoPage('/produto/a');
 assert.equal(audit.checks.find(c=>c.id==='sitemap').status,'pass');
 assert.equal(audit.checks.find(c=>c.id==='broken-links').status,'issue');
 assert(calls.every(([endpoint,options])=>endpoint.startsWith('https://comparacel.com.br/')&&options.redirect==='manual'&&!options.headers?.Authorization));
 await assert.rejects(auditSeoPage('https://evil.test/produto/a'));
 } finally {globalThis.fetch=original;}
});
test('unavailable reads remain unknown and never claim indexation or measured Core Web Vitals',async()=>{
 const original=globalThis.fetch;
 try {globalThis.fetch=async()=>{throw new Error('unavailable');};const audit=await auditSeoPage('/produto/a');assert(audit.checks.every(c=>c.status==='unknown'));}finally{globalThis.fetch=original;}
});
