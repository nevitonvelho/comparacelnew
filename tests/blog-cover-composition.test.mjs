import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const code=ts.transpileModule(await readFile('lib/blog-cover-composition.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {blogCoverComposition}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const rule=(name,category='',topic='Guia de compra')=>blogCoverComposition({name,category,topic,title:topic});
test('known product types receive physical composition rules with universal anti-duplication safeguards',()=>{
 const cases=[['Ar-condicionado split inverter','air-conditioner'],['Lava-louças compacta','dishwasher'],['Lava e seca 12kg','laundry'],['Geladeira duplex com freezer','refrigerator'],['Freezer horizontal','freezer'],['Cooktop 4 bocas','cooktop'],['Fogão 5 bocas','stove'],['Forno micro-ondas','microwave'],['Forno elétrico','oven'],['Air Fryer 5L','air-fryer'],['Cafeteira espresso','coffee-maker'],['Liquidificador','kitchen-small-appliance'],['TV 55 polegadas','television'],['Monitor 27 polegadas','monitor'],['Notebook','laptop'],['Smartphone','phone-tablet'],['Tablet','phone-tablet'],['Fone bluetooth TWS','earbuds'],['Headset sem fio','headphones'],['Smartwatch','watch'],['Aspirador robô','robot-vacuum'],['Aspirador vertical','vacuum'],['Ventilador de teto','fan'],['Umidificador de ar','air-treatment'],['Impressora','printer'],['Câmera digital','camera'],['Parafusadeira','tools'],['Escova secadora','personal-care']];
 for(const [name,kind]of cases){const result=rule(name);assert.equal(result.kind,kind,name);assert.match(result.instruction,/Show EXACTLY ONE instance/);assert.match(result.instruction,/Never copy a catalog collage/);assert.match(result.instruction,/Do not invent ports/);assert.match(result.instruction,/generous margin/);}
});
test('air conditioners show one indoor unit and exclude exterior components across installation types',()=>{
 for(const name of ['Ar-condicionado Split','Ar-condicionado portátil','Ar-condicionado de janela','Ar-condicionado cassete']){const result=rule(name);assert.match(result.instruction,/Omit the outdoor condenser\/compressor unit entirely/);assert.match(result.instruction,/Never show two indoor units/);}
 assert.match(rule('Ar-condicionado Split').instruction,/one indoor evaporator unit/);
 assert.match(rule('Ar-condicionado portátil').instruction,/portable indoor air conditioner standing on the floor/);
 assert.match(rule('Ar-condicionado de janela').instruction,/suitable wall\/window opening/);
 assert.match(rule('Ar-condicionado cassete').instruction,/ceiling mounting/);
 assert.match(blogCoverComposition({topic:'Ar-condicionado portátil',title:'Guia'}).instruction,/standing on the floor/);
});
test('reference identity wins over unrelated article keywords while precise model types win over broad categories',()=>{
 assert.equal(rule('Geladeira duplex','eletrodomésticos','Ar-condicionado ou geladeira').kind,'refrigerator');
 assert.equal(rule('Modelo X','geladeiras','Guia de televisões').kind,'refrigerator');
 assert.equal(rule('Aspirador robô','aspiradores').kind,'robot-vacuum');
 assert.equal(rule('Fone TWS','fones de ouvido').kind,'earbuds');
 assert.equal(rule('Escova secadora','eletrodomésticos').kind,'personal-care');
});
test('pairs are treated as one product and unknown categories use a neutral fallback without guessed features',()=>{
 assert.match(rule('Earbuds TWS').instruction,/exactly one matching left\/right pair/);
 assert.match(rule('Smartphone').instruction,/front and back views side by side, choose one view/);
 const fallback=rule('Produto de categoria nova');assert.equal(fallback.kind,'generic');assert.match(fallback.instruction,/neutral studio surface/);assert.match(fallback.instruction,/rather than inventing an installation/);
});
