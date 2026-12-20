import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const compile = async (file, map = {}) => { let code = ts.transpileModule(await readFile(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText; for (const [name, url] of Object.entries(map)) code = code.replace(JSON.stringify(name), JSON.stringify(url)); return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`; };
const model = await compile('lib/product-model.ts');
const { displayName, productFacts } = await import(await compile('lib/product-facts.ts', { './product-model': model }));
const { saoPauloTimestamp } = await import(await compile('lib/blog-dates.ts'));
const spec = (slug, display) => ({ slug, name: slug, display });

test('store titles become short names that keep the model code', () => {
  const name = displayName('Nobreak Coletek Energia UPS PG II, 1400VA, Bivolt, 2 Baterias, 8 Tomadas - PGII-1400BA-2B8T');
  assert.ok(name.length <= 60 && name.endsWith('PGII-1400BA-2B8T'), name);
  assert.equal(displayName("'Samsung Smart TV 55\" U8100F"), 'Samsung Smart TV 55" U8100F');
  assert.equal(displayName('Console Xbox Series X'), 'Console Xbox Series X');
});
test('implausible sheet values are left out instead of shown', () => {
  const facts = Object.fromEntries(productFacts({ name: 'Ar Split Inverter', category: 'ar-condicionado', specs: [spec('energia-de-resfriamento', '9 BTUs'), spec('tipo-de-climatizacao', 'Frio')] }).map(item => [item.label, item.value]));
  assert.deepEqual(facts, { Ciclo: 'Frio', Tipo: 'Split', Inverter: 'Sim' });
  const fridge = productFacts({ name: 'Geladeira 385 L', category: 'geladeiras', specs: [spec('largura', '62,1 cm'), spec('altura', '176,6 m'), spec('profundidade', '72,1 cm')] }, 6);
  assert.equal(fridge.find(item => item.label === 'L × A × P').value, '62,1 × 176,6 × 72,1 cm');
});
test('metadata dates carry the same calendar day readers see', () => assert.equal(saoPauloTimestamp('2026-10-28T00:52:00.000Z'), '2026-10-27T21:52:00-03:00'));
