import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const compile = path => ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const dataUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const offersUrl = dataUrl(compile('lib/product-offers.ts'));
const { catalogStores, productsForStore } = await import(dataUrl(compile('lib/catalog-stores.ts').replace('"./product-offers"', JSON.stringify(offersUrl))));
const offer = (storeId, price, available = true) => ({ id: `${storeId}-${price}`, storeId, store: storeId, price, available, url: 'https://www.amazon.com.br/dp/product' });
const products = [{ id: 'a', price: 40, offers: [offer('arno', 40), offer('benoit', 60), offer('benoit', 65)] }, { id: 'b', price: 20, offers: [offer('benoit', 20, false), offer('kabum', 30)] }];
test('counts products once per store and excludes unavailable offers', () => {
  assert.deepEqual(catalogStores(products).map(s => [s.id, s.count]), [['arno', 1], ['benoit', 1], ['kabum', 1]]);
});
test('a selected store controls both the product selection and displayed price and purchase links', () => {
  const selected = productsForStore(products, 'benoit');
  assert.equal(selected.length, 1);
  assert.equal(selected[0].price, 60);
  assert.ok(selected[0].offers.every(o => o.storeId === 'benoit'));
  assert.equal(products[0].offers.length, 3);
  assert.equal(products[0].price, 40);
  assert.deepEqual(productsForStore(products, 'missing'), []);
  assert.equal(productsForStore(products, ''), products);
});
