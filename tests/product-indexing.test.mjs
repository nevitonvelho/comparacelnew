import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const offers = url('export const purchaseOffers = product => product.identityReviewRequired ? [] : product.offers.filter(offer => offer.available !== false && offer.price > 0);');
const model = url('export const publicProductSlug = id => id; export const specHasValue = value => Boolean(value?.trim());');
const { productIndexable } = await import(url(compile(await readFile('lib/product-indexing.ts', 'utf8')).replace('"./product-offers"', JSON.stringify(offers)).replace('"./product-model"', JSON.stringify(model))));
const visibility = compile(await readFile('lib/search-visibility.ts', 'utf8')).replace('"./firebase/admin"', JSON.stringify(url('export const getAdminDatabase = () => null;'))).replace('"./server-cache"', JSON.stringify(url('export const unstable_cache = fn => fn;')));
const { searchPathsFromReport } = await import(url(visibility));

const product = (id, category, stores, extra = {}) => ({ id, category, identityReviewRequired: false, offers: stores.map((store, index) => ({ store, price: 100 + index, available: true })), specs: Array.from({ length: 8 }, () => ({ display: '1' })), ...extra });

test('only pages that compare stores, attract searches or belong to core categories are indexed', () => {
  const searched = new Set(['/produto/searched-cooler']);
  assert.equal(productIndexable(product('two-stores', 'perifericos', ['Kabum', 'Amazon']), searched), true);
  assert.equal(productIndexable(product('same-store-twice', 'perifericos', ['Kabum', 'Kabum']), searched), false, 'two offers of one store do not compare');
  assert.equal(productIndexable(product('searched-cooler', 'componentes-de-computador', ['Kabum']), searched), true);
  assert.equal(productIndexable(product('fridge', 'geladeiras', ['Kabum']), searched), true);
  assert.equal(productIndexable(product('lonely-mouse', 'perifericos', ['Kabum']), searched), false);
  assert.equal(productIndexable(product('review', 'perifericos', ['Kabum', 'Amazon'], { identityReviewRequired: true }), searched), false);
});

test('without search data no page is dropped from the index', () => {
  assert.equal(productIndexable(product('lonely-mouse', 'perifericos', ['Kabum']), null), true);
});

test('search report rows become decoded paths with impressions', () => {
  const paths = searchPathsFromReport({ rows: [
    { keys: ['https://comparacel.com.br/produto/a'], impressions: 4 },
    { keys: ['https://comparacel.com.br/produto/sem-impressao'], impressions: 0 },
    { keys: ['https://comparacel.com.br/produto/fog%C3%A3o/'], impressions: 1 },
  ], previousRows: [{ keys: ['https://comparacel.com.br/produto/antiga'], impressions: 2 }] });
  assert.deepEqual([...paths].sort(), ['/produto/a', '/produto/antiga', '/produto/fogão']);
  assert.equal(searchPathsFromReport(null), null);
  assert.equal(searchPathsFromReport({}), null);
});

test('a page without its own text and with a short sheet stays out until one of them is completed', () => {
  const short = { specs: [{ display: '4' }, { display: '—' }] }, searched = new Set(['/produto/thin']);
  assert.equal(productIndexable(product('thin', 'fogoes', ['Amazon', 'Shopee'], short), searched), false);
  assert.equal(productIndexable(product('thin', 'fogoes', ['Amazon', 'Shopee'], { ...short, description: 'palavra '.repeat(80) }), searched), true);
  assert.equal(productIndexable(product('thin', 'fogoes', ['Amazon', 'Shopee']), searched), true);
});
