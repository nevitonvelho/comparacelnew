import {ServerRequest,ServerResponse} from '@/lib/http';
import {getAdminDatabase} from '@/lib/firebase/admin';
import {flushCatalogSearchQueue} from '@/lib/catalog-search-sync';
import {adminFailure} from '@/lib/admin-api';
export async function POST(request:ServerRequest){
 if(!process.env.CRON_SECRET || request.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)return ServerResponse.json({error:'Não autorizado.'},{status:401});
 try{return ServerResponse.json(await flushCatalogSearchQueue(getAdminDatabase()),{headers:{'Cache-Control':'no-store'}});}catch(error){return adminFailure(error);}
}
