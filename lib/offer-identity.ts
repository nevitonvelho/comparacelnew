import {compareProductIdentity,type ProductIdentity,type IdentityDecision,type IdentitySpec} from './product-identity';
function offerBrand(value:string){const compact=value.replace(/\s+/g,'');return /^(?:3coracoes|trescoracoes|tres)$/.test(compact)?'tres coracoes':value;}
function explicitModels(specs:IdentitySpec[]=[]){
 return specs.filter(spec=>/^(?:model|(?:(?:nome|numero|codigo|referencia)(?: do| de)? )?modelo(?: alfanumerico| do fabricante)?)$/.test(String(spec.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim())).map(spec=>String(spec.value??spec.value_text??spec.display??'').toUpperCase().replace(/[^A-Z0-9]/g,'')).filter(value=>value.length>=3&&!/^(?:GENERICO|NA|NAOSEAPLICA|NAOINFORMADO|CAFETEIRA|GELADEIRA|SMARTPHONE)$/.test(value));
}
function modelCodes(value:ProductIdentity,rawName=value.name){
 const excluded=/^(?:\d+(?:GB|TB|MB|HZ|W|V|BTU|BTUS|MM|CM|L|KG|K)|DDR\d|AM\d|LGA\d+|HDR\d+|HDMI\d*|USB\d*|WIFI\d*|BLUETOOTH\d*|\d+G)$/;
 const tokens=((rawName+' '+(value.attributes.model||[]).join(' ')).toUpperCase().match(/\b[A-Z0-9]+(?:[.\/-][A-Z0-9]+)*\b/g)||[]).map(token=>token.replace(/[^A-Z0-9]/g,'')).filter(token=>token.length>=4&&/[A-Z]/.test(token)&&/\d/.test(token)&&!excluded.test(token)&&!/^B0[A-Z0-9]{8}$/.test(token)&&!['3CORACOES','TRES'].includes(token));
 return [...new Set(tokens)];
}
// Offer attachment can use a complete manufacturer model plus explicit variants.
// This rule does not change product merges, which still require their stronger proof.
export function compareOfferIdentity(expected:ProductIdentity,actual:ProductIdentity,names:{expected?:string;actual?:string;expectedSpecs?:IdentitySpec[];actualSpecs?:IdentitySpec[]}={}):IdentityDecision{
 expected={...expected,brand:offerBrand(expected.brand)};actual={...actual,brand:offerBrand(actual.brand)};
 const accessory=/^(?:suporte|capa|pelicula|carregador|cabo|controle remoto|peca|refil|reposicao)\b/;
 if(accessory.test(expected.name)!==accessory.test(actual.name))return {relation:'different',reasons:[],conflicts:['Anúncio de acessório não corresponde ao produto principal'],missing:[]};
 const decision=compareProductIdentity(expected,actual);
 if(decision.relation==='same'||decision.conflicts.length)return decision;
 if(!expected.brand||expected.brand!==actual.brand||!expected.category||expected.category!==actual.category)return decision;
 const left=modelCodes(expected,names.expected),right=modelCodes(actual,names.actual);
 const namedLeft=explicitModels(names.expectedSpecs),namedRight=explicitModels(names.actualSpecs);
 const titleWords=actual.name.toUpperCase().match(/[A-Z0-9]+/g)||[];
 const titleHasModel=(model:string)=>titleWords.some((_,start)=>[1,2,3,4].some(length=>titleWords.slice(start,start+length).join('')===model));
 const namedShared=namedLeft.filter(code=>namedRight.includes(code)||(!namedRight.length&&titleHasModel(code)));
 const shared=[...left.filter(code=>right.includes(code)),...namedShared];
 if(!shared.length||left.some(code=>!right.includes(code))||right.some(code=>!left.includes(code)))return decision;
 const missing=decision.missing.filter(reason=>reason!=='Atributo ausente: model');
 const required:string[]=[];
 if(/geladeira|refrigerador|freezer|cafeteira|lavadora|lava loucas|micro ondas|microondas|ar condicionado|air fryer|fritadeira|forno|secadora/.test(expected.name))required.push('voltage','color');
 if(/\btv\b|televisor|monitor/.test(expected.name))required.push('size');
 if(/notebook|tablet|smartphone|iphone|galaxy/.test(expected.name)){
  required.push('storage','color');
  // Short phone family names do not identify regional/SIM/hardware variants.
  if(/smartphone|iphone|galaxy/.test(expected.name)&&!shared.some(code=>/^SM[A-Z0-9]{6,}$/.test(code)))return decision;
 }
 if(!required.length)return decision;
 for(const key of required)if(!expected.attributes[key]?.length||!actual.attributes[key]?.length)missing.push(`Atributo necessário ausente: ${key}`);
 if(missing.length)return {...decision,missing:[...new Set(missing)]};
 return {relation:'same',reasons:[`Marca, modelo completo (${shared.join(', ')}) e atributos de versão coincidem`],conflicts:[],missing:[]};
}
