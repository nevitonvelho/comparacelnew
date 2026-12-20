import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = (await readFile('lib/admin-import-model.ts', 'utf8')).replace(/^import .*$/gm, '');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { inferImportSpec } = await import('data:text/javascript;base64,' + Buffer.from('const slugify=v=>v.toLowerCase();class AdminError extends Error{}\n' + code).toString('base64'));
const read = value => { const spec = inferImportSpec('Campo', value); return [spec.type, spec.value, spec.unit]; };
test('the thousands dot of power, speed and resolution is not a decimal', () => {
  assert.deepEqual(read('12.000 BTU'), ['number', '12000', 'BTU']);
  assert.deepEqual(read('1.400 W'), ['number', '1400', 'W']);
  assert.deepEqual(read('10.000 dpi'), ['number', '10000', 'dpi']);
  assert.deepEqual(read('1.5 W'), ['number', '1.5', 'W']);
  assert.deepEqual(read('1,4 kW'), ['number', '1.4', 'kW']);
  assert.deepEqual(read('1.250 kg'), ['number', '1.250', 'kg']);
});
