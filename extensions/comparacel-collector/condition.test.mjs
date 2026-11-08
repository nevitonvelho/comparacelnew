import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const reader=await readFile(new URL('./discovery-reader.js',import.meta.url),'utf8');
function condition(title,label,metadata){
 const node=text=>({textContent:text,id:'',getClientRects:()=>[{}]});
 const context={comparacelDiscovery:{normalize:value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()},document:{querySelectorAll(selector){
  if(selector==='h1, #productTitle')return [node(title)];
  if(selector==='script[type="application/ld+json"]')return metadata?[{textContent:JSON.stringify(metadata)}]:[];
  if(selector.startsWith('[data-testid='))return label?[node(label)]:[];
  return [];
 }}};
 vm.runInNewContext(reader,context);return context.comparacelReadCondition();
}
test('recusa título usado mesmo com metadados de produto novo',()=>{
 assert.equal(condition('Cafeteira Três Corações (Usado)','Novo',{ '@type':'Product',itemCondition:'https://schema.org/NewCondition'}),'used');
});
test('recusa seminovo, recondicionado e mostruário',()=>{
 for(const label of ['Seminovo','Recondicionado','Reembalado','Mostruário','Open box'])assert.equal(condition('Cafeteira',label),'used');
});
test('condição usada prevalece sobre texto novo no mesmo campo',()=>assert.equal(condition('Cafeteira','Usado — como novo'),'used'));
test('exige evidência explícita de novo sem inferir pelo nome de modelo',()=>{
 assert.equal(condition('Fogão Star New',''),'unknown');
 assert.equal(condition('Fogão Star New','Novo | 10 vendidos'),'new');
 assert.equal(condition('Cafeteira','',{'@type':'Product',itemCondition:'https://schema.org/NewCondition'}),'new');
});
