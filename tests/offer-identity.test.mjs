import test from 'node:test';
import assert from 'node:assert/strict';
import {loadModule} from './helpers/catalog-search-modules.mjs';
const {compareOfferIdentity}=await loadModule('offer-identity');
const {productIdentity}=await loadModule('product-identity');
const make=name=>productIdentity({name,brand:'Electrolux',category:'geladeiras'});
test('complete appliance model and explicit voltage/color can confirm an offer without GTIN; missing or divergent variants cannot',()=>{
 const source=make('Geladeira Electrolux IF41 Branca 220V');
 assert.equal(compareOfferIdentity(source,make('Refrigerador Electrolux Branco IF41 220V')).relation,'same');
 for(const name of ['Geladeira Electrolux IF41 Branca 127V','Geladeira Electrolux IF42 Branca 220V','Geladeira Electrolux IF41 Prata 220V','Geladeira Electrolux Branca 220V','Geladeira Electrolux IF41 Branca','Geladeira Electrolux IF41 220V'])assert.notEqual(compareOfferIdentity(source,make(name)).relation,'same',name);
 assert.notEqual(compareOfferIdentity(make('Geladeira Electrolux IF41 Branca'),make('Geladeira Electrolux IF41 Branca')).relation,'same');
});
test('model matching retains regional suffixes and excludes accessories',()=>{
 const tv=productIdentity({name:'TV Philips 32PHG6910/78 32 polegadas',brand:'Philips',category:'televisores'});
 const other=productIdentity({name:'TV Philips 32PHG6910 32 polegadas',brand:'Philips',category:'televisores'});
 assert.notEqual(compareOfferIdentity(tv,other,{expected:'TV Philips 32PHG6910/78 32 polegadas',actual:'TV Philips 32PHG6910 32 polegadas'}).relation,'same');
 const accessory=productIdentity({name:'Suporte para TV Philips 32PHG6910/78 32 polegadas',brand:'Philips',category:'televisores'});
 assert.equal(compareOfferIdentity(tv,accessory).relation,'different');
});

test('named manufacturer models can attach appliance offers with exact brand, color and voltage, without requiring GTIN',()=>{
 const source=productIdentity({name:'Cafeteira Espresso Passione Preta 127V',brand:'Tres Coracoes',category:'cafeteiras'});
 const make=name=>productIdentity({name,brand:'Tres Coracoes',category:'cafeteiras'});
 const specs=[{name:'Modelo',value:'Passione'}];
 assert.equal(compareOfferIdentity(source,make('Cafeteira Passione Preto 127V'),{expectedSpecs:specs,actualSpecs:specs}).relation,'same');
 for(const name of ['Cafeteira Passione Preto 220V','Cafeteira Passione Vermelha 127V','Cafeteira Passione Preto'])assert.notEqual(compareOfferIdentity(source,make(name),{expectedSpecs:specs,actualSpecs:specs}).relation,'same');
 assert.notEqual(compareOfferIdentity(source,make('Cafeteira Lov Preto 127V'),{expectedSpecs:specs,actualSpecs:[{name:'Modelo',value:'Lov'}]}).relation,'same');
});
