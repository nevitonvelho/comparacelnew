import assert from 'node:assert/strict';
import test from 'node:test';
import {loadModule} from './helpers/catalog-search-modules.mjs';
const {comparisonFacts,comparisonIndexable}=await loadModule('comparison-quality');
const {comparisonRows}=await loadModule('product-model');
const {categoryProductPage,categoryPagePath}=await loadModule('category-landing');
const {productFromData}=await loadModule('product-data');
const spec=(slug,display,number=null,unit='')=>({key:'Dados:'+slug,slug,name:slug,group:'Dados',order:0,display,number,unit,higherIsBetter:true});
const a={id:'a',name:'Modelo A',brand:'Marca',category:'celulares',specs:[spec('bateria','5000 mAh',5000,'mAh'),spec('tela','6 polegadas',6,'polegadas'),spec('camera','Não informado')]};
const b={...a,id:'b',name:'Modelo B',specs:[spec('bateria','6000 mAh',6000,'mAh'),spec('tela','6 polegadas',6,'polegadas'),spec('camera','50 MP',50,'MP')]};
test('only two-sided known characteristics count as verified differences',()=>{
 const facts=comparisonFacts(a,b);assert.equal(facts.shared.length,2);assert.equal(facts.differences.length,1);assert.equal(facts.missing.length,1);assert(comparisonIndexable(a,b));
 assert(!comparisonIndexable({...a,specs:[]},b));assert(!comparisonIndexable(a,{...b,category:'notebooks'}));
 assert(!comparisonIndexable(a,{...b,id:'a'}));
});
test('numeric highlights require finite values, compatible units and unambiguous fields',()=>{
 assert.equal(comparisonRows(a,b).find(r=>r.slug==='bateria').winner,'b');
 const other={...b,specs:[spec('bateria','6 Ah',6,'Ah')]};assert.equal(comparisonRows(a,other).find(r=>r.slug==='bateria').winner,null);
 assert.equal(comparisonRows(a,{...b,specs:[spec('bateria','6000 mAh',Infinity,'mAh')]}).find(r=>r.slug==='bateria').winner,null);
 const duplicate={...b,specs:[spec('bateria','6000 mAh',6000,'mAh'),spec('bateria','7000 mAh',7000,'mAh')]};assert.equal(comparisonRows(a,duplicate).find(r=>r.slug==='bateria').b,'—');
 const regrouped={...b,specs:b.specs.map(s=>({...s,key:'Outra:'+s.slug,group:'Outra seção'}))};assert.equal(comparisonRows(a,regrouped).length,3);
});
test('different device types in one broad category do not become indexable comparisons',()=>{
 assert(!comparisonIndexable({...a,category:'componentes-de-computador',name:'Processador AMD X'},{...b,category:'componentes-de-computador',name:'Memória Kingston 8GB'}));
});
test('category pagination is stable, complete and rejects impossible pages',()=>{
 const products=Array.from({length:51},(_,i)=>({id:'p'+i,name:String(i).padStart(3,'0'),category:i===50?'notebooks':'celulares'})).reverse();
 const pages=[1,2,3].map(page=>categoryProductPage(products,'celulares',String(page)));
 assert.deepEqual(pages.map(p=>p.products.length),[24,24,2]);assert.equal(new Set(pages.flatMap(p=>p.products.map(x=>x.id))).size,50);
 for(const page of ['0','-1','1.5','4','abc',['1','2']])assert.equal(categoryProductPage(products,'celulares',page),null);
 assert.equal(categoryPagePath('celulares',1),'/celulares');assert.equal(categoryPagePath('celulares',2),'/celulares/pagina/2');
});
test('family presentation removes empty punctuation without inventing a variant',()=>{
 const product=productFromData('iphone',{name:'Apple iPhone 15 128GB Preto',familyName:'Apple iPhone 15 ( ) —',familyGrouped:true,offers:[],specs:[]});
 assert.equal(product.name,'Apple iPhone 15');assert(product.familyGrouped);
});


test('conflicting declared quantities are withheld without inventing a corrected unit',()=>{
 const p=productFromData('phone',{name:'Telefone',categorySlug:'celulares',offers:[],specs:[
  {keySlug:'peso',name:'Peso',unit:'g',value_number:196,display:'196 g'},
  {keySlug:'peso-do-item',name:'Peso do item',unit:'Quilogramas',value_number:196,display:'196 Quilogramas'},
  {keySlug:'peso-da-embalagem',name:'Peso da embalagem',unit:'kg',value_number:1,display:'1 kg'},
 ]});
 assert.equal(p.specs.length,1);assert.equal(p.specs[0].slug,'peso-da-embalagem');assert(p.qualityWarnings[0].startsWith('Peso:'));
 const same=productFromData('phone',{name:'Telefone',offers:[],specs:[{keySlug:'peso',unit:'g',value_number:196,display:'196 g'},{keySlug:'peso-do-item',unit:'kg',value_number:.196,display:'0,196 kg'}]});
 assert.equal(same.specs.length,2);assert.deepEqual(same.qualityWarnings,[]);
});


test('a conflicting named generation is held for review without confusing storage, colors or TV URL punctuation',async()=>{
 const {historicalModelConflict}=await loadModule('product-quality');
 assert(historicalModelConflict('apple-iphone-17e-de-256-gb-preto','Apple iPhone 18 Pro de 256 GB — Preto'));
 assert(!historicalModelConflict('samsung-galaxy-s25-128gb-preto','Samsung Galaxy S25 256GB Azul'));
 assert(!historicalModelConflict('tv-philips-50pug7300-78','TV Philips 50PUG7300/78'));
 const p=productFromData('apple-iphone-17e-de-256-gb-preto',{name:'Apple iPhone 18 Pro de 256 GB — Preto',offers:[],specs:[]});assert(p.identityReviewRequired);
 assert(!comparisonIndexable({...a,identityReviewRequired:true},b));
});
