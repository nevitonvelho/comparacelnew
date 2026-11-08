import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
let code=ts.transpileModule(await readFile('lib/awin-specs.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace('"cheerio"',JSON.stringify(import.meta.resolve('cheerio')));
const {extractAwinSpecifications:extract}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const row=(name,description='')=>({name,description,brand:'Marca',mpn:'modelo',productUrl:'https://www.kabum.com.br/produto/123/modelo'});
const values=result=>Object.fromEntries(result.specs.map(s=>[s.slug,s.value]));
test('notebook separates RAM from SSD and retains source evidence',()=>{
 const result=extract(row('Notebook Intel Core i7-13620H, 16GB RAM, SSD 512GB, 15.6" FHD, GeForce RTX 4060, Windows 11 Home'), 'notebooks');const s=values(result);
 assert.equal(s['memoria-ram'],'16');assert.equal(s.armazenamento,'512GB');assert.equal(s.processador,'Intel Core i7-13620H');assert.equal(s['tamanho-da-tela'],'15.6');assert.equal(s['placa-de-video'],'GeForce RTX 4060');assert(result.evidence.every(e=>e.sourceUrl===row('').productUrl&&e.field==='title'));
 assert.equal(values(extract(row('Notebook MSI Thin A15 AMD Ryzen 7-7735HS, 16GB RAM'),'notebooks')).processador,'AMD Ryzen 7-7735HS');
 assert.equal(values(extract(row('Notebook Intel Core i7 16GB RAM'),'notebooks')).processador,'Intel Core i7');
 assert.equal(values(extract(row('iMac Apple 24", Chip M4, 16GB RAM'),'computadores')).processador,'M4');
});
test('monitor properties are category-specific and decimal values stay numeric',()=>{
 const s=values(extract(row('Monitor 27", QHD, IPS, 180Hz, 0,5ms, HDMI 2.1, DisplayPort 1.4'),'monitores'));
 assert.equal(s['taxa-de-atualizacao'],'180');assert.equal(s['tempo-de-resposta'],'0.5');assert.equal(s['tecnologia-da-tela'],'IPS');assert.equal(s.hdmi,'HDMI 2.1');
 assert.equal(values(extract(row('Headset 50mm, 7.1, 20Hz'),'fones-de-ouvido'))['tamanho-da-tela'],undefined);
});
test('uses explicit description labels, decodes entities, and does not invent absent or negative features',()=>{
 const s=values(extract(row('Notebook Modelo','Equipado com 16 GB de mem&oacute;ria RAM DDR5 e SSD de alta qualidade. Sem Bluetooth. Sem Wi-Fi. Resolu&ccedil;&atilde;o: 1920 x 1080.'),'notebooks'));
 assert.equal(s['memoria-ram'],'16');assert.equal(s.resolucao,'1920 x 1080');assert.equal(s.armazenamento,undefined);assert.equal(s.bluetooth,undefined);assert.equal(s['wi-fi'],undefined);
 assert.equal(extract(row('Produto Modelo','Consulte o fabricante.'),'perifericos').specs.length,0);
 const neg=values(extract(row('Notebook sem Bluetooth e sem Wi-Fi, sem HDMI'),'notebooks'));assert.equal(neg.bluetooth,undefined);assert.equal(neg['wi-fi'],undefined);assert.equal(neg.hdmi,undefined);
 assert.equal(values(extract(row('Notebook Modelo','Memória expansível até 32GB RAM, suporta SSD 1TB.'),'notebooks'))['memoria-ram'],undefined);
});
test('storage is distinct from phone RAM; capacity and power retain their units',()=>{
 assert.equal(values(extract(row('Smartphone 8GB RAM, 128GB, Câmera 48MP'),'celulares')).armazenamento,'128GB');
 assert.equal(values(extract(row('Fonte 650W, 80 PLUS Gold'),'componentes-de-computador')).potencia,'650');
 assert.equal(values(extract(row('Ar-condicionado LG 9.000 BTUs 220V'),'ar-condicionado'))['capacidade-de-refrigeracao'],'9000');
 assert.equal(values(extract(row('Ar-condicionado LG 12000 BTUs'),'ar-condicionado'))['capacidade-de-refrigeracao'],'12000');
});
