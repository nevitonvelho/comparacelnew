import ts from 'typescript';
import {readFileSync,writeFileSync} from 'node:fs';
const source=ts.transpileModule(readFileSync('lib/product-family.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replaceAll('export ','');
writeFileSync('extensions/comparacel-collector/product-family.js',`// Generated from lib/product-family.ts by scripts/build-extension-family.mjs.\n(()=>{\n${source}\nglobalThis.comparacelProductFamily={productFamily,sameProductFamily};\n})();\n`);
