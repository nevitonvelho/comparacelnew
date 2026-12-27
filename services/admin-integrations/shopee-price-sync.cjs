'use strict';
// Scheduled inside the integrations container: node shopee-price-sync.cjs [--dry-run] [--limit=N]
const Module=require('node:module');
const originalLoad=Module._load;
Module._load=function(name,parent,isMain){return name==='server-only'?{}:originalLoad.call(this,name,parent,isMain);};
const {shopeeApiConfigured}=require('./lib/shopee-affiliate.js');
const {syncShopeePrices}=require('./lib/shopee-price-sync.js');
const {getLaravelDatabase}=require('./lib/laravel-database.js');
const dryRun=process.argv.includes('--dry-run'),limit=Number(process.argv.find(value=>value.startsWith('--limit='))?.slice(8))||undefined;
async function refreshPublicCache(){
 const response=await fetch(process.env.ADMIN_CACHE_URL||'https://comparacel.com.br/api/internal/catalog-cache',{method:'POST',headers:{Authorization:`Bearer ${process.env.ADMIN_CACHE_TOKEN||''}`},signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!response.ok)throw new Error(`Public cache refresh HTTP ${response.status}`);
}
(async()=>{
 if(!shopeeApiConfigured())throw new Error('API da Shopee não configurada');
 let saved=false;
 const onChange=(target,price,condition,from)=>{saved=true;if(dryRun)console.log(`${target.productId.slice(0,60)} ${target.cents===null?'-':target.cents/100} -> ${price} (${condition}${from?", a partir de":""})`);};
 const onSkip=(target,reason)=>console.log(`MANTIDO ${target.productId.slice(0,60)}: ${reason}`);
 const onHide=target=>console.log(`OCULTADO ${target.productId.slice(0,60)}: 7 dias fora da API`);
 try{const result=await syncShopeePrices(getLaravelDatabase(),{dryRun,limit,onChange,onSkip,onHide});saved||=result.saved+result.hidden>0;console.log(JSON.stringify({dryRun,...result}));}
 finally{if(saved&&!dryRun)await refreshPublicCache();}
})().catch(error=>{console.error(error instanceof Error?error.message:'Falha na atualização da Shopee');process.exitCode=1;});
