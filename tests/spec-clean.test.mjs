import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=ts.transpileModule(await readFile('lib/spec-quality.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {cleanSpecDisplay}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const script=`(function(f) {var _np=(window.P._namespace("DetailPageProductOverviewTemplatesJava"));if(_np.guardFatal){_np.guardFatal(f)(_np);}else{f(_np);}}(function(P) { P.when('A').execute(function(A){ A.on('a:truncate:po-attribute-truncate-8:updated', function(data) { var isTruncated = !data.truncateInstance.getIfTextFits(); var seeMoreElement = document.getElementById('po-attribute-see-more-id-8'); if(seeMoreElement){ seeMoreElement.style.display = isTruncated ? '' : 'none'; } }); }); }));`;

test('captured store scripts, "Ver mais" widgets and their duplicated text are removed',()=>{
  const full='2x Portas USB 3.2 Gen 1 (5 Gbps) sendo a porta ao lado do HDMI energizada, Habilitado para upgrades, Teclado Numérico, Tecnologia Anti reflexo Acer ComfyView';
  assert.equal(cleanSpecDisplay(`${script} ${full}${full.slice(0,90)}… Ver mais`),full);
});
test('store rating widgets, leftover scripts and inline CSS are not specifications',()=>{
  assert.equal(cleanSpecDisplay("4,7 4,7 de 5 estrelas (812) var dpAcrHasRegisteredArcLinkClickAction; P.when('A', 'ready').execute"),'');
  assert.equal(cleanSpecDisplay('.sandbox-product .video { position: relative; padding-bottom: 56.25%; }'),'');
});
test('ordinary values stay intact',()=>{
  for(const value of ['15,6 Polegadas','Windows 11 Home','Nintendo Switch, Nintendo Switch Lite, PC, Steam','.jpg, .tiff, .gif (imagens); .doc e .docx','Até 100 folhas, Até 30 cartões, Até 100 folhas Ofício'])assert.equal(cleanSpecDisplay(value),value);
  assert.equal(cleanSpecDisplay('Bluetooth 4.0, Wi-Fi,'),'Bluetooth 4.0, Wi-Fi');
});
