import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
const source = ts.transpileModule(await readFile('frontend-astro/src/lib/group-invite.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { groupInvite } = await import('data:text/javascript,' + encodeURIComponent(source));
test('only WhatsApp and Grupromo invites become the join button', () => {
  for (const link of ['https://chat.whatsapp.com/AbC123', 'https://whatsapp.com/channel/0029Va', 'https://www.whatsapp.com/channel/0029Va?x=1', ' https://chat.whatsapp.com/AbC123 ', 'https://app.grupromo.com.br/g/ofertas-8s7t5']) assert.equal(groupInvite(link), link.trim());
  for (const link of ['', undefined, 'http://chat.whatsapp.com/a', 'https://chat.whatsapp.com.evil.test/a', 'javascript:alert(1)', 'https://wa.me/5511', 'https://chat.whatsapp.com/', 'https://app.grupromo.com.br/login', 'https://app.grupromo.com.br.evil.test/g/a']) assert.equal(groupInvite(link ?? ''), '');
});
