import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(new URL('../lib/request-origin.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { requestOrigin } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
function request(host, url) {
  return { headers: new Headers(host ? { host } : {}), urlInfo: new URL(url) };
}
test('reverse proxy domain replaces internal Next.js address without trusting forwarded host', () => {
  const req = request('comparacel.com.br', 'https://127.0.0.1:3000/api/admin/blog');
  req.headers.set('x-forwarded-host', 'untrusted.example');
  assert.equal(requestOrigin(req), 'https://comparacel.com.br');
  assert.notEqual(requestOrigin(req), 'https://untrusted.example');
});
test('local browser origin keeps its port and missing Host falls back to Next.js origin', () => {
  assert.equal(requestOrigin(request('127.0.0.1:3300', 'http://127.0.0.1:3000/api')), 'http://127.0.0.1:3300');
  assert.equal(requestOrigin(request(null, 'https://comparacel.com.br/api')), 'https://comparacel.com.br');
});
