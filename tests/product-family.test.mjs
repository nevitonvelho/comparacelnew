import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {loadModule} from './helpers/catalog-search-modules.mjs';
const {sameProductFamily,productFamily}=await loadModule('product-family');
const ac=name=>({name,brandName:'Midea',categorySlug:'ar-condicionado'});
const pairs=[
 [{name:'Ar-condicionado Hw LG Dual Inverter Voice +ai 9.000 Fr Branco',brand:'LG',category:'ar-condicionado'},{name:'Ar Condicionado Hi Wall LG Dual Inverter Voice AI 9.000 Btus Quente e Frio 220v R-32',brand:'LG',category:'ar-condicionado'},true],
 [{name:'Ar-condicionado Hw LG Dual Inverter Voice +ai 9.000 Fr Branco',brand:'LG',category:'ar-condicionado'},{name:'LG Ar Condicionado Split LG Dual Inverter AI Voice 9000 BTU/h Frio S3-Q09AA31F - 220 Volts',brand:'LG',category:'ar-condicionado'},true],
 [{name:'Cadeira XT Racer Defender NR17 - XTR-033',brand:'XT Racer',specs:[{name:'Modelo',value:'XTR-065'}]},{name:'Cadeira XT Racer Draco NR17 - XTR-065',brand:'XT Racer',specs:[{name:'Modelo',value:'XTR-065'}]},false],
 [{name:'Cadeira Gamer ThunderX3 Core Modern',brand:'ThunderX3',specs:[{name:'Modelo',value:'ThunderX3'}]},{name:'Cadeira Gamer ThunderX3 Sakura',brand:'ThunderX3',specs:[{name:'Modelo',value:'ThunderX3'}]},false],
 [{name:'Cadeira XT Racer Defender NR17',brand:'XT Racer',specs:[{name:'Modelo',value:'NR17'}]},{name:'Cadeira XT Racer Draco NR17',brand:'XT Racer',specs:[{name:'Modelo',value:'NR17'}]},false],
 [{name:'Fone de Ouvido Sem Fio JBL Wave Beam 2 Preto',brand:'JBL',specs:[{name:'Número do modelo',value:'JBLWBEAM2BLK'}]},{name:'Fone de Ouvido JBL JBLWBEAM2BLK Wave Beam Microfone Integrado Preto',brand:'JBL'},true],
 [{name:'Air Cooler Noctua AMD Intel 120mm Marrom - NH-U12A',brand:'Noctua'},{name:'Air Cooler Noctua AMD Intel 92mm Marrom e Prata - NH-D9L',brand:'Noctua'},false],
 [ac('Ar Condicionado Split Midea AI Ecomaster 12000 BTUs Frio 220V 38EZVCA12M5'),ac('Ar Condicionado Split Midea AI Ecomaster 9000 BTUs Quente e Frio 127V 38EZVQA09M5'),true],
 [ac('Ar Condicionado Split Midea AI Ecomaster 12000 BTUs Frio'),ac('Ar Condicionado Split Midea Xtreme Save Connect 12000 BTUs Frio'),false],
 [ac('Ar Condicionado Split Midea AI Ecomaster'),{...ac('Ar Condicionado Split Midea AI Ecomaster'),brandName:'Samsung'},false],
 [ac('Ar Condicionado Split Midea AI Ecomaster'),ac('Ar Condicionado Portátil Midea AI Ecomaster'),false],
 [{name:'Samsung Galaxy S25 128GB Preto',brand:'Samsung'},{name:'Samsung Galaxy S25 256GB Azul',brand:'Samsung'},true],
 [{name:'Samsung Galaxy S25',brand:'Samsung'},{name:'Samsung Galaxy S24',brand:'Samsung'},false],
 [{name:'Processador AMD Ryzen 7 7800X3D',brand:'AMD'},{name:'Processador AMD Ryzen 7 8700F',brand:'AMD'},false],
 [{name:'Placa Mãe ASUS ROG Strix B760-A Gaming',brand:'Asus'},{name:'Placa Mãe ASUS ROG Strix Z890-E Gaming',brand:'Asus'},false],
 [{name:'Geladeira Brastemp BRM46MB 127V Branca',brand:'Brastemp'},{name:'Geladeira Brastemp BRM46MB 220V Preta',brand:'Brastemp'},true],
 [{name:'Fone JBL Wave Buds 2 Branco',brand:'JBL'},{name:'Fone JBL Wave Buds 3 Preto',brand:'JBL'},false],
 [{name:'Liquidificador Arno 2L 127V',brand:'Arno'},{name:'Liquidificador Arno 3L 220V',brand:'Arno'},false],
];
await (await import('node:fs/promises')).writeFile('/tmp/product-family-fixtures.json',JSON.stringify(pairs));
test('named lines group variants, preserve models and generations and exclude unknown families',()=>{
 for(const [a,b,expected]of pairs)assert.equal(sameProductFamily(a,b),expected,JSON.stringify([a,b]));
 assert(!productFamily({name:'Produto sem marca'}));
});
test('extension uses identical family rules and still tries at most five candidates',async()=>{
 const ctx={URL,URLSearchParams};vm.runInNewContext(await readFile('extensions/comparacel-collector/product-family.js','utf8'),ctx);
 vm.runInNewContext(await readFile('extensions/comparacel-collector/discovery-core.js','utf8'),ctx);
 for(const [a,b,expected]of pairs)assert.equal(ctx.comparacelProductFamily.sameProductFamily(a,b),expected);
 const target={...ac('Ar Condicionado Split Midea AI Ecomaster 12000 BTUs Frio'),product_name:'Ar Condicionado Split Midea AI Ecomaster 12000 BTUs Frio',brand_name:'Midea'};
 const items=Array.from({length:12},(_,i)=>({marketplace:'amazon',title:'Ar Condicionado Split Midea AI Ecomaster 9000 BTUs Quente e Frio 220V',url:`https://www.amazon.com.br/dp/B${String(i).padStart(9,'0')}`}));
 assert.equal(ctx.comparacelDiscovery.nextAutomaticCandidates(items,target).length,5);
 assert.equal(ctx.comparacelDiscovery.offerFamilyCandidate(items[0].title,target,'Midea'),true);
 assert.equal(ctx.comparacelDiscovery.offerFamilyCandidate(items[0].title,target,'Samsung'),false);
 const query=ctx.comparacelDiscovery.searchTerms(target);assert(query.includes('ecomaster'));assert(!query.includes('12000'));
});
