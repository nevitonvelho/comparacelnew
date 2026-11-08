// Run from the compiled admin integration directory. Dry run unless --apply.
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const Module=require('node:module'),originalLoad=Module._load;
Module._load=function(name,parent,isMain){if(name==='server-only')return {};return originalLoad.call(this,name,parent,isMain);};
const {getLaravelDatabase}=require('./lib/laravel-database.js');
const {productFamily}=require('./lib/product-family.js');
const {mergeCatalogProducts}=require('./lib/catalog-product-merge.js');
const db=getLaravelDatabase(),snapshot=await db.collection('products').get(),groups=new Map();
for(const doc of snapshot.docs){
 const data=doc.data();if(data.mergedInto||data.isActive!==true)continue;
 const f=productFamily(data);if(!f)continue;
 const key=f.category+'|'+f.key;
 if(!groups.has(key))groups.set(key,[]);
 groups.get(key).push({id:doc.id,...data});
}
const plans=[...groups].filter(([,items])=>items.length>1).map(([key,items])=>({key,items:items.sort((a,b)=>(b.offers?.length||0)-(a.offers?.length||0)||a.id.localeCompare(b.id))}));
const report=plans.map(({key,items})=>({key,products:items.map(p=>({id:p.id,name:p.name,offers:p.offers?.length||0}))}));
writeFileSync(process.env.FAMILY_REPORT_PATH||'/tmp/comparacel-family-plan.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({groups:plans.length,products:plans.reduce((n,p)=>n+p.items.length,0),report:process.env.FAMILY_REPORT_PATH||'/tmp/comparacel-family-plan.json'}));
if(!process.argv.includes('--apply'))process.exit(0);
const results=[],skipped=[];
for(const {items} of plans){
 const targetId=items[0].id;
 for(const source of items.slice(1)){
  try{
   const target=(await db.doc('products/'+targetId).get()).data();
   results.push(await mergeCatalogProducts(db,{uid:'catalog-family-migration'},{sourceId:source.id,targetId,sourceRevision:Number(source.adminRevision)||0,targetRevision:Number(target.adminRevision)||0,confirmed:true,family:true}));
  }catch(error){skipped.push({sourceId:source.id,targetId,error:error.message});}
 }
}
writeFileSync('/tmp/comparacel-family-results.json',JSON.stringify({results,skipped},null,2));
console.log(JSON.stringify({merged:results.length,skipped:skipped.length,results:'/tmp/comparacel-family-results.json'}));
