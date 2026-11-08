// Restore groups whose original members no longer meet the refined family rule.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),Module=require('node:module'),load=Module._load;
Module._load=function(name,parent,isMain){if(name==='server-only')return {};return load.call(this,name,parent,isMain);};
const {getLaravelDatabase}=require('./lib/laravel-database.js'),{productFamily}=require('./lib/product-family.js');
const db=getLaravelDatabase(),report=JSON.parse(readFileSync('/tmp/comparacel-family-results.json','utf8'));
writeFileSync('/tmp/comparacel-family-initial-results.json',JSON.stringify(report));
const plans=JSON.parse(readFileSync('/tmp/comparacel-family-plan.json','utf8')),bad=new Set();
for(const plan of plans){
 const docs=await db.getAll(...plan.products.map(p=>db.doc('products/'+p.id)));
 const keys=new Set(docs.map(d=>{const f=productFamily(d.data());return f?f.category+'|'+f.key:'unknown:'+d.id;}));
 if(keys.size>1){const result=report.results.find(r=>plan.products.some(p=>p.id===r.id));if(result)bad.add(result.id);}
}
const reverted=[];
for(const result of [...report.results].reverse().filter(r=>bad.has(r.id))){
 await db.runTransaction(async tx=>{
  const sourceRef=db.doc('products/'+result.sourceId),targetRef=db.doc('products/'+result.id),backupRef=db.doc('productMerges/'+result.mergeId);
  const [s,t,b]=await tx.getAll(sourceRef,targetRef,backupRef),source=s.data(),target=t.data(),backup=b.data();
  if(!backup||source.mergedInto!==result.id||Number(source.adminRevision)!==Number(backup.sourceBefore.adminRevision)+1||Number(target.adminRevision)!==Number(backup.targetBefore.adminRevision)+1)throw new Error('Concurrent edit; restoration stopped for '+result.sourceId);
  const mappings=await tx.get(db.collection('adminImportSources').where('productId','==',result.id));
  const original=backup.sourceBefore.offers||[];
  const movedIds=new Map(original.flatMap(o=>[[o.id,o.id],['offer-merged-'+createHash('sha256').update(result.sourceId+':'+String(o.id)).digest('hex').slice(0,20),o.id]]));
  tx.set(sourceRef,backup.sourceBefore);tx.set(targetRef,backup.targetBefore);
  for(const m of mappings.docs){const data=m.data();const offer=original.find(o=>o.external_id&&(data.externalId===o.external_id||m.id.endsWith('-'+o.external_id)));
   if(offer||movedIds.has(data.awinOfferId))tx.update(m.ref,{productId:result.sourceId,...(data.awinOfferId?{awinOfferId:movedIds.get(data.awinOfferId)||offer?.id||data.awinOfferId}:{})});
  }
  tx.update(backupRef,{familyReverted:true,familyRevertedAt:new Date().toISOString(),familyRevertedReason:'Trailing manufacturer code must distinguish models'});
 });
 reverted.push(result.mergeId);
}
writeFileSync('/tmp/comparacel-family-repair.json',JSON.stringify({groups:[...bad],reverted},null,2));
console.log(JSON.stringify({restoredGroups:bad.size,revertedMerges:reverted.length}));
