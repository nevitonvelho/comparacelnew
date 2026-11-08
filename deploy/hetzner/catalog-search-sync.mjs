const response=await fetch('https://comparacel.com.br/api/cron/catalog-search',{method:'POST',headers:{Authorization:`Bearer ${process.env.CRON_SECRET}`},signal:AbortSignal.timeout(55000)});
if(!response.ok)throw new Error(`Search synchronization HTTP ${response.status}`);
console.log(await response.text());
