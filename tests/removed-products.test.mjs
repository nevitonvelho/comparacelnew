import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
const compile = async path => ts.transpileModule(await readFile(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const data = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const model = data(await compile('../lib/product-model.ts'));
const { publicProductSlug } = await import(model);
const { removedProductDestination } = await import(data((await compile('../lib/removed-products.ts')).replace('"./product-model"', JSON.stringify(model))));

test('removed products redirect by full id and by public slug, never to another redirect', () => {
  const id = 'notebook-acer-aspire-5-15-6-amd-ryzen-7-5700u-radeon-graphics-16gb-ddr4-512gb-ssd-linux-awin-115463-b3552aa29b22';
  for (const slug of [id, publicProductSlug(id)]) assert.equal(removedProductDestination(slug), '/produto/acer-aspire-5-notebook-15-6-amd-ryzen-5-512gb-ssd-16gb-b083lgfdgj');
  assert.equal(removedProductDestination('ssd-crucial-p3-500gb-nvme-m-2-2280-ct500p3ssd8-awin-115463-7a0a13a42146'), '/armazenamento');
  assert.equal(removedProductDestination('acer-aspire-5-notebook-15-6-amd-ryzen-5-512gb-ssd-16gb-b083lgfdgj'), null);
  assert.equal(removedProductDestination('constructor'), null);
});
