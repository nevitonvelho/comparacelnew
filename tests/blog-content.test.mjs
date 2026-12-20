import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const url=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const admin=url(compile(await readFile('lib/admin-model.ts','utf8')));
const model=url(compile(await readFile('lib/blog-model.ts','utf8')).replace('"./admin-model"',JSON.stringify(admin)));
let source=compile(await readFile('lib/blog-render.ts','utf8'));
for(const [name,target]of Object.entries({'./blog-model':model,'cheerio':import.meta.resolve('cheerio')}))source=source.replaceAll(JSON.stringify(name),JSON.stringify(target)).replaceAll("'"+name+"'",JSON.stringify(target));
const {renderBlogContent}=await import(url(source));
const render=props=>renderBlogContent(props.text,props.blocks);
test('plain articles display clickable citations instead of raw Markdown, including PDF parentheses',()=>{
 const result=render({text:'Segundo a fabricante ([playstation.com](https://www.playstation.com/manual.pdf?utm_source=openai)).\n\nVeja [Manual](https://example.org/manual(2026).pdf).'});
 assert(result.includes('href="https://www.playstation.com/manual.pdf?utm_source=openai"'));
 assert(result.includes('>playstation.com</a>'));
 assert(result.includes('href="https://example.org/manual(2026).pdf"'));
 assert(!result.includes('[playstation.com]'));assert.equal((result.match(/<p>/g)||[]).length,2);
});
test('editor paragraphs, lists and quotes render citations while existing links remain valid',()=>{
 const result=render({text:'',blocks:[{type:'paragraph',data:{text:'<b>Fonte:</b> [Fabricante](https://example.org/manual)'}},{type:'list',data:{style:'unordered',items:[{content:'[Ficha](https://example.org/ficha)',items:[]}]}},{type:'quote',data:{text:'[Manual](https://example.org/manual)',caption:'[Suporte](https://example.org/suporte)'}}]});
 assert(result.includes('<b>Fonte:</b>'));assert.equal((result.match(/<a /g)||[]).length,4);
 const existing=render({text:'',blocks:[{type:'paragraph',data:{text:'<a href="https://example.org">[Rótulo](https://example.org/outro)</a>'}}]});
 assert.equal((existing.match(/<a /g)||[]).length,1);
});
test('citation rendering keeps text escaped and refuses unsafe URLs',()=>{
 const result=render({text:'<script>alert(1)</script> [Ataque](javascript:alert(1)) [<img src=x onerror=alert(1)>](https://example.org)'});
 assert(!result.includes('<script'));assert(!result.includes('<img'));assert(!result.includes('href="javascript:'));
 assert(result.includes('&lt;script&gt;'));assert(result.includes('href="https://example.org"'));
});
test('own links are followed, other sites only get noopener and store links keep nofollow',()=>{
 const result=render({text:'',blocks:[{type:'paragraph',data:{text:'<a href="https://comparacel.com.br/blog/x?a=1#b">a</a> <a href="https://www.samsung.com/br/" rel="nofollow" style="x">b</a> <a href="https://www.amazon.com.br/dp/1?tag=t">c</a> <a href="https://meli.la/1">d</a> <a href="https://comparacel.com.br.evil.com/">e</a>'}}]});
 assert(result.includes('<a href="/blog/x?a=1#b">a</a>'));assert(result.includes('<a href="https://www.samsung.com/br/" rel="noopener">b</a>'));
 assert.equal((result.match(/nofollow/g)||[]).length,2);assert(result.includes('<a href="https://comparacel.com.br.evil.com/" rel="noopener">'));assert(!result.includes('style'));
});
test('tables render with headings and sanitized cells, and the model limits them',async()=>{
 const block={type:'table',data:{withHeadings:true,content:[['Modelo','Litros'],['<b>A</b><script>alert(1)</script>','<iframe src="https://a.com">x</iframe>380']]}};
 const result=render({text:'',blocks:[block]});
 assert(result.includes('<thead><tr><th scope="col">Modelo</th>'));assert(result.includes('<td><b>A</b></td>'));assert(!/script|iframe/.test(result));
 const {validateBlogBlocks}=await import(model);
 assert.deepEqual(validateBlogBlocks([{...block,data:{...block.data,stretched:true}}]),[block]);
 assert.throws(()=>validateBlogBlocks([{type:'table',data:{content:[Array(13).fill('x')]}}]),/12 colunas/);
});
