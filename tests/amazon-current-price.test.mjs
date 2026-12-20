import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const admin = url(compile(await readFile('lib/admin-model.ts', 'utf8')));
const code = compile(await readFile('lib/amazon-current-price.ts', 'utf8')).replace('"./admin-model"', JSON.stringify(admin))
  .replace('"./amazon-creators"', JSON.stringify(url('export const amazonApiConfigured=()=>true,keepAmazonPixPrice=(price,stored)=>stored&&Math.abs(price*90-stored)<=1?stored/100:price,fetchAmazonApiPrice=async()=>{if(globalThis.amz.api instanceof Error)throw globalThis.amz.api;return globalThis.amz.api};')))
  .replace('"./amazon-buying-options"', JSON.stringify(url('export const fetchAmazonBuyingOptions=async()=>{if(globalThis.amz.options instanceof Error)throw globalThis.amz.options;return globalThis.amz.options};')));
const { currentAmazonPrice } = await import(url(code));
const ask = (api, options, collected = null, stored = null) => { globalThis.amz = { api, options }; return currentAmazonPrice('B012345678', collected, stored); };
const none = { price: null, reason: '' }, down = new Error('fora do ar');

test('API first, then sellers, then the collected price', async () => {
  assert.equal(await ask({ price: 100 }, down, 80), 100);
  assert.equal(await ask({ price: 100 }, down, null, 9000), 90);
  assert.equal(await ask(none, { price: 120, none: false }, 80), 120);
  assert.equal(await ask(down, down, 80), 80);
});
test('Nothing is saved without a confirmed price, nor when nobody sells the product', async () => {
  await assert.rejects(ask(down, down), error => error.status === 409 && /não confirmou/.test(error.message));
  await assert.rejects(ask(none, { price: null, none: true }, 80), error => error.status === 409 && /Ninguém vende/.test(error.message));
});
