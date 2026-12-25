import ts from 'typescript';
import {readFileSync,writeFileSync,mkdirSync,existsSync,rmSync,symlinkSync,realpathSync,lstatSync,copyFileSync,unlinkSync,renameSync} from 'node:fs';
import {resolve,dirname,relative,join} from 'node:path';
const root=process.cwd(),out=resolve(process.env.ADMIN_BUILD_DIR||'/tmp/comparacel-admin-integrations');
mkdirSync(out,{recursive:true});
const built=new Set();
function compile(file){
 file=resolve(file);if(built.has(file))return;built.add(file);
 let source=readFileSync(file,'utf8').replaceAll('@/lib/server-cache','comparacel:public-cache');
 const imports=ts.preProcessFile(source).importedFiles;
 for(const item of imports){const name=item.fileName;if(!name.startsWith('.')&&!name.startsWith('@/'))continue;
  const base=name.startsWith('@/')?resolve(root,name.slice(2)):resolve(dirname(file),name);
  const target=[base+'.ts',join(base,'index.ts')].find(existsSync);if(!target)throw new Error('Unresolved internal module: '+name+' in '+file);
  compile(target);
 }
 source=source.replace(/(["'])@\//g,`$1${relative(dirname(file),root).replaceAll('\\','/')||'.'}/`);
 const result=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true},fileName:file});
 const dest=join(out,relative(root,file).replace(/\.ts$/,'.js'));mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,result.outputText);
}
const routes=['products','products/[id]','products/[id]/status','products/[id]/price','products/reload-preview','categories','references','dashboard','users','extension','upload','catalog-search','awin','awin/feed','blog','blog/products','blog/generate','blog/image','stories','stories/generate','stories/poster','seo','seo/page','seo/generate','seo/audit','seo/optimize','seo/oauth','seo/oauth/callback','import','specs-ai'];
for(const route of routes)compile(join(root,'server/api/admin',route,'route.ts'));
compile(join(root,'lib/amazon-price-sync.ts'));
compile(join(root,'lib/shopee-price-sync.ts'));
writeFileSync(join(out,'routes.json'),JSON.stringify(routes));
writeFileSync(join(out,'package.json'),'{"type":"commonjs"}');
writeFileSync(join(out,'server.cjs'),readFileSync('services/admin-integrations/server.cjs'));
for(const name of ['amazon-price-sync.cjs','shopee-price-sync.cjs'])writeFileSync(join(out,name),readFileSync(join('services/admin-integrations',name)));
console.log(JSON.stringify({output:out,modules:built.size,routes:routes.length}));

if(process.argv.includes('--with-dependencies')){
 const {createRequire}=await import('node:module');const {nodeFileTrace}=createRequire(import.meta.url)('@vercel/nft');
 const modulesPath=join(out,'node_modules');if(!existsSync(modulesPath))symlinkSync(join(root,'node_modules'),modulesPath,'dir');
 const entries=[...built].map(file=>join(out,relative(root,file).replace(/\.ts$/,'.js')));entries.push(join(out,'server.cjs'),join(out,'amazon-price-sync.cjs'),join(out,'shopee-price-sync.cjs'));
 const {fileList}=await nodeFileTrace(entries,{base:'/',processCwd:root,mixedModules:true});
 const prefix=realpathSync(join(root,'node_modules'))+'/';const destination=join(out,'runtime-node_modules');let copied=0;
 for(const name of fileList){const path=resolve('/',name);if(!existsSync(path))continue;const resolved=realpathSync(path);if(!resolved.startsWith(prefix)||!lstatSync(resolved).isFile())continue;const dest=join(destination,resolved.slice(prefix.length));mkdirSync(dirname(dest),{recursive:true});copyFileSync(resolved,dest);copied++;}
 if(lstatSync(modulesPath).isSymbolicLink())unlinkSync(modulesPath);else throw new Error('Use a new output directory for dependency packaging.');
 renameSync(destination,modulesPath);console.log(JSON.stringify({runtimeFiles:copied}));
}
