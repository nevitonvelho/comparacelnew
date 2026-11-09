import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import ts from 'typescript';
const code=ts.transpileModule(await fs.readFile('lib/catalog-curation.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {curateCatalogProduct:curate}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('accessories are excluded despite compatibility with a primary appliance',()=>{
 for(const [name,category] of [['Adaptador HP USB-C para VGA','perifericos'],['Adaptador Kingston para SSD 2.5','armazenamento'],['Suporte Fixo Universal para TVs','televisoes'],['Base com Cooler para Notebook','notebooks'],['Kit reposição para Robô Aspirador','aspirador-de-po'],['Filamento PLA para Impressora','impressoras'],['Capa para iPhone 16','celulares'],['Gift Card Airbnb','software-e-servicos'],['Mario Kart 8 Deluxe','games-e-acessorios']])assert.equal(curate(name,category).eligible,false,name);
});
test('primary type wins over compatibility words and variants keep their category',()=>{
 for(const [name,category,expected] of [['Headset Gamer para PC, Notebook e Celulares','notebooks','fones-de-ouvido'],['Apple Watch Series 10 GPS, Pulseira Esportiva','celulares','smartwatches'],['SmartWatch Husky, Pulseira Extra','celulares','smartwatches'],['Memória RAM para Notebook Corsair','notebooks','componentes-de-computador'],['Scanner de Mesa Canon','computadores','impressoras'],['Console Nintendo Switch','games-e-acessorios','consoles-e-controles'],['Notebook Acer Aspire 5','notebooks','notebooks'],['Impressora HP Laser','impressoras','impressoras'],['iPhone 16 Apple 256GB','celulares','celulares'],['Roteador TP-Link','rede-e-conectividade','rede-e-conectividade']])assert.deepEqual({eligible:curate(name,category).eligible,category:curate(name,category).category},{eligible:true,category:expected},name);
 assert.equal(curate('Samsung Galaxy S25','celulares').eligible,true);
 assert.equal(curate('Mario Kart 8 Deluxe','celulares',true).eligible,false);
 assert.equal(curate('Kit com 3 Ventoinhas Corsair','componentes-de-computador').eligible,false);
 assert.equal(curate('Cafeteira Arno Genio S','celulares',true).category,'cafeteiras');
 assert.equal(curate('Ar-condicionado LG 9000 BTUs','celulares',true).category,'ar-condicionado');
 assert.equal(curate('Micro-ondas Panasonic 34L','celulares',true).category,'micro-ondas');
});

test('a food processor is not filed as a computer part', () => {
  // "Processador" matched the CPU rule, so a Polishop food processor was imported
  // into componentes-de-computador. The catalogue has no appliance category for it,
  // so it must stay out of the showcase rather than land in the wrong one.
  const kitchen = curate('Processador de Alimentos Power Nutri Machine iCHEF Polishop 127V', '', true);
  assert.equal(kitchen.eligible, false);
  assert.notEqual(kitchen.category, 'componentes-de-computador');

  for (const name of ['Processador AMD Ryzen 7 5700X', 'Processador Intel Core i5-12400F']) {
    assert.equal(curate(name, '', true).category, 'componentes-de-computador', name);
  }
  assert.equal(curate('Liquidificador Power Nutri 220V', '', true).category, 'liquidificador');
});
