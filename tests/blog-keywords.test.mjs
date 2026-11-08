import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile = source => ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const admin=url(compile(await readFile('lib/admin-model.ts','utf8')));
const {parseBlogKeywordCsv}=await import(url(compile(await readFile('lib/blog-keywords.ts','utf8')).replace('"./admin-model"',JSON.stringify(admin))));
test('Ubersuggest BOM/CRLF export retains supplied metrics and does not invent missing numbers',()=>{
 const rows=parseBlogKeywordCsv('\uFEFFNo,Keyword,Volume,Position,Est. Visits,CPC,SEO Difficulty\r\n1,"qual o melhor video game da atualidade",480,2,251,0.96,20\r\n2,"melhor console",,,,0.1,\r\n');
 assert.deepEqual(rows[0],{keyword:'qual o melhor video game da atualidade',volume:480,position:2,visits:251,difficulty:20});
 assert.equal(rows[1].volume,null);
});
test('localized CSV supports separators, escaped quotes, line breaks and duplicate terms',()=>{
 const rows=parseBlogKeywordCsv('Palavra-chave;Volume;Posição;Visitas Est.;SEO Difficulty\n"console, ""novo""";200;3;20;18\n"melhor\nconsole";100;4;10;20\nMELHOR CONSOLE;100;4;10;20');
 assert.equal(rows.length,2);assert.equal(rows[0].keyword,'console, "novo"');assert.equal(rows[1].keyword,'melhor console');
});
test('invalid, unrelated and oversized exports are rejected',()=>{
 for(const input of ['',null,'URL,Traffic\na,1','Keyword\n"unclosed','Keyword\n<script>','Keyword\n'+'a'.repeat(121),'Keyword\n'+'x'.repeat(200000),'Keyword\n'+Array.from({length:101},(_,i)=>'keyword '+i).join('\n')])assert.throws(()=>parseBlogKeywordCsv(input));
});
