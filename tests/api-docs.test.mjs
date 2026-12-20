import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';

const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const { siteOpenApi } = await import(url(compile(await readFile('lib/api-docs/site-openapi.ts', 'utf8'))));
const methods = ['get', 'post', 'put', 'patch', 'delete'];

test('every server/api route and method is documented in the OpenAPI spec', async () => {
  const files = (await readdir('server/api', { recursive: true })).filter(file => file.endsWith('route.ts'));
  assert.ok(files.length > 40);
  for (const file of files) {
    const path = '/api/' + file.replace(/\\/g, '/').replace(/\/?route\.ts$/, '').replace(/\[([^\]]+)\]/g, '{$1}');
    const entry = siteOpenApi.paths[path.replace(/\/$/, '')];
    assert.ok(entry, `${path} is missing from lib/api-docs/site-openapi.ts`);
    const source = await readFile(`server/api/${file}`, 'utf8');
    for (const method of methods) {
      const exported = new RegExp(`export\\s+(?:async\\s+function|const)\\s+${method.toUpperCase()}\\b`).test(source);
      assert.equal(Boolean(entry[method]), exported, `${method.toUpperCase()} ${path}`);
    }
  }
});

test('every referenced error response is defined', () => {
  const refs = JSON.stringify(siteOpenApi).match(/#\/components\/responses\/\w+/g) ?? [];
  for (const ref of new Set(refs)) assert.ok(siteOpenApi.components.responses[ref.split('/').pop()], ref);
});
