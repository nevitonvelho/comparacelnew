import test from 'node:test';
import assert from 'node:assert/strict';
import { offerMismatch } from '../lib/offer-mismatch.ts';

const brands = ['Philco', 'Midea', 'Electrolux', 'Samsung', 'Hisense', 'Oster', 'Rise Mode', 'Mach1', 'JBL', 'Soundcore', 'Cooler Master', 'Apple', 'Genérico', 'Intel'];
const check = (name, brand, title, listed = '') => offerMismatch({ name, brand }, { name: title, brand: listed }, brands);

test('a listing of another brand is never an offer of the product', () => {
  assert.match(check('Micro-ondas Philco 20l Branco Pmo23b 110v', 'Philco', 'Micro-ondas 20L Branco MasterCook Midea 110V', 'Midea'), /^marca/);
  assert.match(check('Ar Condicionado Portátil Springer Midea 12.000 Btus Frio', 'Midea', 'Ar-Condicionado Portátil Electrolux 12.000 BTUS Frio (SP12F)'), /^marca/);
  assert.match(check('Air Cooler Gamer Rise Mode Storm 8', 'Rise Mode', 'Air Cooler Mach1 Storm Digital'), /^marca/);
});
test('another version is refused with the attribute that differs', () => {
  assert.match(check('Ar Condicionado Hisense 9.000 Btus', 'Hisense', 'Ar Condicionado Hisense 18000 BTUs'), /^BTUs/);
  assert.match(check('Cooktop Itatiaia 5 Bocas', 'Itatiaia', 'Cooktop Itatiaia 4 Bocas'), /^bocas/);
  assert.match(check('Micro-ondas Mondial 110V', 'Mondial', 'Micro-ondas Mondial 220V'), /^voltagem/);
  assert.match(check('Apple iPhone 16 (128 GB)', 'Apple', 'Apple iPhone 16 (256 GB)'), /^armazenamento/);
});
test('missing data, synonyms, colours and memory never block', () => {
  for (const [name, brand, title, listed] of [
    ['Ar Condicionado Springer Midea 9.000 BTUs', 'Midea', 'Ar-condicionado Midea Carrier 9000 BTUs 220V', 'Springer'],
    ['iPhone 16e (128 GB) - Preto', 'Genérico', 'Apple iPhone 16e de 128 GB — Azul', 'Apple'],
    ['soundcore P30i da Anker', 'Soundcore', 'Fone Anker P30i Branco', 'Anker'],
    ['Acer Nitro V 15 RTX 4050 32GB RAM', 'Acer', 'Notebook Acer Nitro V 15 32GB 512GB Linux', 'Acer'],
    ['Celular X 4G 128GB', 'X', 'Celular X 128GB expansível até 1TB', ''],
    ['Fogão 5 Bocas Bivolt', '', 'Fogão 5 Bocas 127/220V', ''],
    ['Notebook Dell Intel Core i5', 'Dell', 'Dell i5 Windows 11', 'Dell'],
  ]) assert.equal(check(name, brand, title, listed), null, title);
});
test('air conditioners of another type, cycle or short capacity are refused', () => {
  const base = 'Ar Condicionado Portátil Midea 12.000 BTUs Frio';
  assert.match(check(base, 'Midea', 'Ar Condicionado de Janela Midea 12.000 BTUs Frio'), /^tipo/);
  assert.match(check('Ar-Condicionado Split Elgin 9.000 BTUs Só Frio', 'Elgin', 'Ar-Condicionado Split Elgin 9.000 BTUs Quente/Frio'), /^ciclo/);
  assert.match(check('Ar Condicionado 12k Elgin Q/f', 'Elgin', 'Ar-Condicionado Elgin 30.000 BTUs Quente/Frio'), /^BTUs/);
  assert.match(check('Cooktop Itatiaia 4 Bocas Preto', 'Itatiaia', 'COOKTOP ITATIAIA ESS 5Q 127/220V'), /^bocas/);
});
test('a part made for the product is refused', () => {
  assert.match(check('Geladeira Electrolux Multidoor IM8B', 'Electrolux', 'Filtro De Água Para A Geladeira Electrolux Im8b'), /^acessório/);
  assert.equal(check('Suporte para Notebook X', 'X', 'Suporte para Notebook X Preto'), null);
});
