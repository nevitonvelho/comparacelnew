'use strict';
// Scheduled inside the integrations container: node amazon-price-sync.cjs [--dry-run] [--limit=N]
const Module=require('node:module');
const originalLoad=Module._load;
Module._load=function(name,parent,isMain){return name==='server-only'?{}:originalLoad.call(this,name,parent,isMain);};
const {amazonApiConfigured}=require('./lib/amazon-creators.js');
const {syncAmazonPrices}=require('./lib/amazon-price-sync.js');
const {getLaravelDatabase}=require('./lib/laravel-database.js');
const dryRun=process.argv.includes('--dry-run'),limit=Number(process.argv.find(value=>value.startsWith('--limit='))?.slice(8))||undefined;
async function refreshPublicCache(){
 const response=await fetch(process.env.ADMIN_CACHE_URL||'https://comparacel.com.br/api/internal/catalog-cache',{method:'POST',headers:{Authorization:`Bearer ${process.env.ADMIN_CACHE_TOKEN||''}`},signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!response.ok)throw new Error(`Public cache refresh HTTP ${response.status}`);
}
(async()=>{
 if(!amazonApiConfigured())throw new Error('API da Amazon não configurada');
 let saved=false;
 const onChange=(target,price)=>{saved=true;if(dryRun)console.log(`${target.productId.slice(0,60)} ${target.cents===null?'-':target.cents/100} -> ${price??"sem oferta"}`);};
 const onReplace=(target,item)=>{saved=true;console.log(`TROCA ${target.productId} | ${target.asin} ${target.cents===null?'-':target.cents/100} -> ${item.asin} ${item.price} | ${item.reason} | ${item.title}`);};
 try{const result=await syncAmazonPrices(getLaravelDatabase(),{dryRun,limit,onChange,onReplace});saved||=result.saved>0;console.log(JSON.stringify({dryRun,...result}));}
 finally{if(saved&&!dryRun)await refreshPublicCache();}
})().catch(error=>{console.error(error instanceof Error?error.message:'Falha na atualização da Amazon');process.exitCode=1;});
