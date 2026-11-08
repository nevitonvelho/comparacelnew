import 'server-only';
import {AdminError} from './admin-model';
export function openSearchConfigured(){return Boolean(process.env.OPENSEARCH_URL && process.env.OPENSEARCH_ENABLED==='true');}
export function openSearchIndex(){const value=process.env.OPENSEARCH_INDEX || 'comparacel-products';if(!/^[a-z][a-z0-9-]{2,100}$/.test(value))throw new AdminError('Índice de busca inválido.',503);return value;}
export async function openSearchRequest<T>(method:string,path:string,body?:unknown,options:{ndjson?:boolean;timeout?:number}={}):Promise<T>{
 if(!openSearchConfigured())throw new AdminError('OpenSearch ainda não configurado.',503);
 let base:URL;
 try{base=new URL(process.env.OPENSEARCH_URL!);}catch{throw new AdminError('Endereço do OpenSearch inválido.',503);}
 if(base.username || base.password || base.search || base.hash || base.pathname!=='/' || (base.protocol!=='https:' && !(base.protocol==='http:' && ['localhost','127.0.0.1','::1','[::1]'].includes(base.hostname))))throw new AdminError('Use HTTPS para o OpenSearch remoto, sem credenciais na URL.',503);
 if(!path.startsWith('/') || path.startsWith('//'))throw new AdminError('Caminho de busca inválido.',503);
 const headers:Record<string,string>={Accept:'application/json','Content-Type':options.ndjson?'application/x-ndjson':'application/json'};
 if(process.env.OPENSEARCH_USERNAME && process.env.OPENSEARCH_PASSWORD)headers.Authorization='Basic '+Buffer.from(`${process.env.OPENSEARCH_USERNAME}:${process.env.OPENSEARCH_PASSWORD}`).toString('base64');
 let response:Response;
 try{response=await fetch(new URL(path,base),{method,headers,...(body!==undefined?{body:options.ndjson?String(body):JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(options.timeout || 2500)});}
 catch{throw new AdminError('OpenSearch indisponível; o catálogo principal permanece disponível.',503);}
 if(!response.ok)throw new AdminError(response.status===404?'Índice de busca ainda não criado.':'O OpenSearch recusou a operação.',response.status===404?404:503);
 return response.json() as Promise<T>;
}
