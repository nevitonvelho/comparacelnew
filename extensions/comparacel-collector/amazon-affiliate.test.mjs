import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const context={URL};vm.runInNewContext(await readFile(new URL('./amazon-affiliate.js',import.meta.url),'utf8'),context);
const link=context.comprarJogoGetAmazonAffiliateLink;
test('monta o link da Amazon com a tag, sem usar a página',async()=>{
 const expected='https://www.amazon.com.br/dp/B0F5X5GYK3?tag=comparacel06-20';
 for(const url of ['https://www.amazon.com.br/dp/B0F5X5GYK3','https://www.amazon.com.br/Nome-do-produto/dp/b0f5x5gyk3/ref=sr_1_1?tag=outra-20&th=1','https://amazon.com.br/gp/product/B0F5X5GYK3','https://www.amazon.com.br/gp/aw/d/B0F5X5GYK3?psc=1'])assert.equal(await link(url),expected);
 assert.equal(await link('https://www.amazon.com.br/dp/B0F5X5GYK3',null),expected);
 assert.equal(await link('https://www.amazon.com.br/dp/B0F5X5GYK3','nova-20'),'https://www.amazon.com.br/dp/B0F5X5GYK3?tag=nova-20');
});
test('recusa outras lojas e páginas que não são de um produto',async()=>{
 for(const url of ['https://www.amazon.com.br/s?k=tv','https://amzn.to/abc','https://www.amazon.com/dp/B0F5X5GYK3','http://www.amazon.com.br/dp/B0F5X5GYK3'])await assert.rejects(link(url),/página individual/);
});
