import 'server-only';
import {backendRequest} from './laravel-api';
import {AdminError} from './admin-model';
import type {ImportSource,CollectedProduct} from './admin-import-model';
export type CatalogMatchDecision={status:'matched'|'pending'|'new';product_id:string|null;creation_id:string|null;decision_id:string;score:number;score_type:'evidence_points';reasons:string[];conflicts:string[];unknown:string[];method:string;candidates:{product_id:string;score:number;opensearch_score:number|null}[];search:{configured:boolean;available:boolean}};
export async function matchCatalogListing(source:ImportSource|'kabum',collected:Pick<CollectedProduct,'externalId'|'name'|'brand'|'specs'>,category:string,targetProductId?:string,purpose:'product'|'offer'|'audit'='product',visual?:{method:string;similarity:number;informative:boolean}):Promise<CatalogMatchDecision>{
 const decision=await backendRequest<CatalogMatchDecision>('catalog-match',{purpose,capture:{source,external_id:collected.externalId,name:collected.name,brand:collected.brand,category,...(visual?{visual}:{}),specs:collected.specs.map(spec=>({name:spec.name,value:String(spec.value),...(spec.unit?{unit:spec.unit}:{})}))},...(targetProductId?{target_product_id:targetProductId}:{})});
 if(!['matched','pending','new'].includes(decision?.status)||!Number.isFinite(decision.score)||!Array.isArray(decision.reasons)||!Array.isArray(decision.conflicts)||!Array.isArray(decision.unknown))throw new AdminError('A API de correspondência retornou uma decisão inválida.',503);
 const id=decision.status==='matched'?decision.product_id:decision.status==='new'?decision.creation_id:null;
 if(decision.status!=='pending'&&(typeof id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||id.length>400))throw new AdminError('Identificador inválido na correspondência do catálogo.',503);
 return decision;
}
export function pendingMatchError(decision:CatalogMatchDecision):AdminError{
 return new AdminError(`Correspondência pendente para revisão (${decision.decision_id}). ${[...decision.conflicts,...decision.unknown.map(field=>`Atributo desconhecido: ${field}`),...decision.reasons].join(' · ')}`,409);
}
