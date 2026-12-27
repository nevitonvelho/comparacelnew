import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
const compile = async path => ts.transpileModule(await readFile(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const data = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const model = data(await compile('../lib/product-model.ts'));
const { publicProductSlug } = await import(model);
const hashes = data(await compile('../lib/removed-product-hashes.ts'));
const { REMOVED_PRODUCT_HASHES } = await import(hashes);
const { removedProductDestination, isRemovedProduct } = await import(data((await compile('../lib/removed-products.ts')).replace('"./product-model"', JSON.stringify(model)).replace('"./removed-product-hashes"', JSON.stringify(hashes))));

test('removed products redirect by full id and by public slug, never to another redirect', () => {
  const id = 'notebook-acer-aspire-5-15-6-amd-ryzen-7-5700u-radeon-graphics-16gb-ddr4-512gb-ssd-linux-awin-115463-b3552aa29b22';
  for (const slug of [id, publicProductSlug(id)]) assert.equal(removedProductDestination(slug), '/produto/acer-aspire-5-notebook-15-6-amd-ryzen-5-512gb-ssd-16gb-b083lgfdgj');
  assert.equal(removedProductDestination('ssd-crucial-p3-500gb-nvme-m-2-2280-ct500p3ssd8-awin-115463-7a0a13a42146'), '/armazenamento');
  assert.equal(removedProductDestination('acer-aspire-5-notebook-15-6-amd-ryzen-5-512gb-ssd-16gb-b083lgfdgj'), null);
  assert.equal(removedProductDestination('constructor'), null);
});

test('deleted products are recognised by full id and public slug; other addresses are not', () => {
  assert.equal(REMOVED_PRODUCT_HASHES.length % 12, 0);
  const id = 'ssd-wd-blue-sn570-250gb-nvme-m-2-2280-western-digital-wds250g3b0c-awin-115463-af64b7a13483';
  assert.equal(isRemovedProduct(id), true);
  assert.equal(isRemovedProduct(publicProductSlug(id)), true);
  for (const slug of ['samsung-smart-tv-55-crystal-uhd-4k-u8100f-2025', 'nunca-existiu', '']) assert.equal(isRemovedProduct(slug), false, slug);
});
