import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {loadModule} from './helpers/catalog-search-modules.mjs';
const {imageFingerprint,compareFingerprints,compareProductImages}=await loadModule('product-image-comparison');
const photo=Buffer.from('<svg width="200" height="200"><rect width="200" height="200" fill="white"/><rect x="60" y="20" width="80" height="160" rx="8" fill="#222"/><rect x="67" y="30" width="66" height="90" fill="#335588"/><circle cx="100" cy="150" r="20" fill="#ddd"/></svg>');
test('normaliza margens e resolução da mesma foto sem serviço externo',async()=>{
 const png=await sharp(photo).png().toBuffer();
 const jpeg=await sharp(photo).resize(400,400).extend({top:40,bottom:40,left:40,right:40,background:'white'}).jpeg({quality:90}).toBuffer();
 const result=await compareFingerprints(await imageFingerprint(png),await imageFingerprint(jpeg));
 assert(result.informative);assert(result.similarity>=0.97,JSON.stringify(result));
 const blank=await sharp({create:{width:100,height:100,channels:3,background:'white'}}).png().toBuffer();
 assert.equal((await compareFingerprints(await imageFingerprint(blank),await imageFingerprint(blank))).informative,false);
 const other=await sharp(Buffer.from('<svg width="200" height="200"><rect width="200" height="200" fill="white"/><circle cx="100" cy="100" r="85" fill="red"/></svg>')).png().toBuffer();
 assert((await compareFingerprints(await imageFingerprint(png),await imageFingerprint(other))).similarity<0.95);
});
test('URL privada, arquivo inválido ou foto ausente não vira evidência de correspondência',async()=>{
 assert.equal(await compareProductImages('http://127.0.0.1/secret','https://example.com/photo.jpg'),null);
 assert.equal(await compareProductImages(null,''),null);
 await assert.rejects(imageFingerprint(Buffer.from('not an image')));
});
