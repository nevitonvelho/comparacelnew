// Additional pass: the same explicit manufacturer model can bridge different titles.
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
const require=createRequire(import.meta.url),Module=require('node:module'),load=Module._load;
Module._load=function(name,parent,isMain){if(name==='server-only')return {};return load.call(this,name,parent,isMain);};
const {getLaravelDatabase}=require('./lib/laravel-database.js'),{productFamily,manufacturerModelKeys,sameProductFamily}=require('./lib/product-family.js'),{mergeCatalogProducts}=require('./lib/catalog-product-merge.js');
const db=getLaravelDatabase(),docs=(await db.collection('products').get()).docs.filter(d=>d.data().isActive===true&&!d.data().mergedInto),known=new Map();
for(const d of docs){const data=d.data(),f=productFamily(data);if(!f)continue;for(const code of manufacturerModelKeys(data)){const key=f.brand+'|'+f.category+'|'+code;if(!known.has(key))known.set(key,[]);known.get(key).push(d.id);}}
const pairs=new Map();
for(const d of docs){const data=d.data(),f=productFamily(data);if(!f)continue;const codes=[...manufacturerModelKeys(data),...(data.name.match(/\b[a-z0-9]+(?:[-/][a-z0-9]+)*\b/gi)||[]).map(w=>w.toLowerCase().replace(/[^a-z0-9]/g,''))];for(const code of codes)for(const id of known.get(f.brand+'|'+f.category+'|'+code)||[]){if(id===d.id)continue;const ids=[id,d.id].sort();pairs.set(ids.join('|'),ids);}}
const plan=[];
for(const ids of pairs.values()){const [a,b]=ids.map(id=>docs.find(d=>d.id===id));if(sameProductFamily(a.data(),b.data())){const sorted=[a,b].sort((x,y)=>(y.data().offers?.length||0)-(x.data().offers?.length||0));plan.push({targetId:sorted[0].id,sourceId:sorted[1].id,names:sorted.map(d=>d.data().name)});}}
writeFileSync('/tmp/comparacel-model-plan.json',JSON.stringify(plan,null,2));console.log(JSON.stringify({pairs:plan.length,examples:plan.slice(0,10)}));
if(!process.argv.includes('--apply'))process.exit(0);
const results=[],skipped=[];
for(const row of plan){
 if(process.env.MODEL_SOURCE_ID && row.sourceId!==process.env.MODEL_SOURCE_ID)continue;
 try{const [s,t]=await db.getAll(db.doc('products/'+row.sourceId),db.doc('products/'+row.targetId));if(s.data().mergedInto||t.data().mergedInto)continue;results.push(await mergeCatalogProducts(db,{uid:'catalog-family-migration'},{sourceId:s.id,targetId:t.id,sourceRevision:Number(s.data().adminRevision)||0,targetRevision:Number(t.data().adminRevision)||0,confirmed:true,family:true}));}catch(error){skipped.push({...row,error:error.message});}
}
writeFileSync('/tmp/comparacel-model-results.json',JSON.stringify({results,skipped},null,2));console.log(JSON.stringify({merged:results.length,skipped:skipped.length}));
