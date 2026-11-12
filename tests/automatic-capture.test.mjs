import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import ts from 'typescript';
const url=s=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(s,{compilerOptions:{module:99,target:9}}).outputText).toString('base64');
const admin=url(await readFile('lib/admin-model.ts','utf8'));const curation=url(await readFile('lib/catalog-curation.ts','utf8'));let source=await readFile('lib/automatic-capture.ts','utf8');source=source.replace("'./admin-model'",JSON.stringify(admin)).replace("'./catalog-curation'",JSON.stringify(curation));
const {automaticCaptureCategory}=await import(url(source));
test('automatic reuse derives the actual category, rather than inheriting the searched product category',()=>{
 assert.equal(automaticCaptureCategory({name:'Headset JBL Quantum 100'},{itemCondition:'new',shippingOrigin:'unknown',category:'ar-condicionado'}),'fones-de-ouvido');
 assert.equal(automaticCaptureCategory({name:'Geladeira Brastemp BRM46MB'},{itemCondition:'new'}),'geladeiras');
});
test('automatic reuse refuses used/unknown conditions, foreign shipping, accessories and unclassified products',()=>{
 for(const [name,itemCondition,shippingOrigin]of [['Headset JBL','used','unknown'],['Headset JBL','unknown','unknown'],['Headset JBL','new','international'],['Capa para iPhone','new','unknown'],['Produto sem identificação','new','unknown']])assert.throws(()=>automaticCaptureCategory({name},{itemCondition,shippingOrigin}));
});

test('automatic reuse refuses accessories and non-new items that name the product anywhere in the title',()=>{
 for(const name of ['Smartphone Galaxy S24 Ultra com Capa e Película','Kit Película Vidro Temperado iPhone 15','Notebook Dell Inspiron Vitrine','Carregador para Notebook Dell 65W','TV Box 4K Android'])
  assert.throws(()=>automaticCaptureCategory({name},{itemCondition:'new'}),name);
 assert.equal(automaticCaptureCategory({name:'Smart TV Samsung 50 Polegadas Crystal UHD'},{itemCondition:'new'}),'televisoes');
});
