import {readFile} from 'node:fs/promises';
import ts from 'typescript';
export const dataUrl=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const modules=new Map();
export async function moduleUrl(file){
 if(modules.has(file))return modules.get(file);
 let source=ts.transpileModule(await readFile('lib/'+file+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/import ["']server-only["'];/g,'');
 const imports=[...source.matchAll(/from ["']\.\/([^"']+)["']/g)].map(m=>m[1]);
 for(const name of new Set(imports))source=source.replaceAll('"./'+name+'"',JSON.stringify(await moduleUrl(name))).replaceAll("'./"+name+"'",JSON.stringify(await moduleUrl(name)));
 source=source.replaceAll('"firebase-admin/firestore"',JSON.stringify(import.meta.resolve("firebase-admin/firestore"))).replaceAll("'firebase-admin/firestore'",JSON.stringify(import.meta.resolve("firebase-admin/firestore")));
 source=source.replaceAll('"sharp"',JSON.stringify(import.meta.resolve("sharp"))).replaceAll("'sharp'",JSON.stringify(import.meta.resolve("sharp")));
 const url=dataUrl(source);modules.set(file,url);return url;
}
export async function loadModule(file){return import(await moduleUrl(file));}
