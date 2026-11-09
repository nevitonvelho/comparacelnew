import {frontendOrigin} from './frontend-origin.mjs';
const response=await fetch(`${frontendOrigin()}/api/cron/catalog-search`,{method:'POST',headers:{Authorization:`Bearer ${process.env.CRON_SECRET}`},signal:AbortSignal.timeout(55000)});
if(!response.ok)throw new Error(`Search synchronization HTTP ${response.status}`);
console.log(await response.text());
