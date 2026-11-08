export type IdentitySpec = {slug?: string; keySlug?: string; name?: string; value?: string; display?: string; value_text?: string; value_number?: number | null; unit?: string};
export type IdentityInput = {name: string; description?:string; brand?: string; category?: string; specs?: IdentitySpec[]};
export type ProductIdentity = {name: string; brand: string; category: string; gtins: string[]; mpns: string[]; models: string[]; attributes: Record<string,string[]>; condition: string};
export type IdentityDecision = {relation: 'same'|'similar'|'different'|'insufficient'; reasons: string[]; conflicts: string[]; missing: string[]};
export const identityText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const code = (value: string) => value.normalize('NFKC').toUpperCase().replace(/[\s-]/g,'');
const identityColor = (value:string) => identityText(value).replace(/\b(preta|branca|dourada|roxa|vermelha)\b/g,color=>({preta:'preto',branca:'branco',dourada:'dourado',roxa:'roxo',vermelha:'vermelho'}[color]!));
const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
export function validGtin(value: string) {
 if(!/^(?:\d{8}|\d{12,14})$/.test(value) || /^0+$/.test(value))return false;
 const digits=[...value].map(Number);const check=digits.pop();
 return (10-digits.reverse().reduce((sum,digit,index)=>sum+digit*(index%2===0?3:1),0)%10)%10===check;
}
export function productIdentity(input: IdentityInput): ProductIdentity {
 const textSpecs:IdentitySpec[]=[];
 // Read explicit product labels only; prose may mention compatible or alternative models.
 const description=String(input.description||'').slice(0,50000).replace(/<[^>]*>/g,'\n');
 for(const line of description.split(/[\n;]+/)){
  const match=line.trim().match(/^(EAN|GTIN|UPC|MPN|Part Number|c[oó]digo do fabricante|modelo)\s*[:=]\s*([a-z0-9][a-z0-9.\/_-]{2,119})\s*$/i);
  if(match)textSpecs.push({name:match[1],value:match[2]});
 }
 const name=identityText(input.name), specs=[...(input.specs || []),...textSpecs],gtins:string[]=[],mpns:string[]=[],attributes:Record<string,string[]>={};
 const add=(key:string,values:string[])=>{if(values.length)attributes[key]=unique([...(attributes[key] || []),...values]);};
 for(const spec of specs){
  const label=identityText(`${spec.slug || spec.keySlug || ''} ${spec.name || ''}`),value=String(spec.value ?? spec.value_text ?? spec.display ?? spec.value_number ?? '').trim();
  if(/\b(ean|gtin|upc|barcode|codigo de barras)\b/.test(label)){const v=value.replace(/\D/g,'');if(validGtin(v))gtins.push(v.padStart(14,'0'));}
  if(/\b(mpn|part number|codigo do fabricante)\b/.test(label) && value.length>=3 && value.length<=120)mpns.push(code(value));
  if(/\b(modelo|model)\b/.test(label) && value.length>=3 && /\d/.test(value) && value.length<=120)add('model',[code(value)]);
  if(/voltagem|tensao/.test(label))add('voltage',identityText(value).includes('bivolt')?['bivolt']:[...value.matchAll(/\b(110|115|120|127|220|230|240)\s*v?\b/gi)].map(m=>m[1]));
  if(/\bcor\b|color/.test(label))add('color',[identityColor(value)]);
  if(/armazenamento|capacidade.*(?:disco|ssd)|memoria interna/.test(label))add('storage',capacities(value+' '+(spec.unit || '')));
  if(/memoria ram|\bram\b/.test(label))add('ram',capacities(value+' '+(spec.unit || '')));
  if(/tamanho.*tela|polegadas|diagonal|tamanho.*caixa/.test(label))add('size',[...(`${value} ${spec.unit || ''}`).matchAll(/(\d+(?:[.,]\d+)?)\s*(mm|pol\b|polegadas?|["″])/gi)].map(m=>m[1].replace(',','.')+(m[2].toLowerCase()==='mm'?'mm':'in')));
 }
 if(!attributes.storage){const capacitiesInName=capacities(input.name);if(capacitiesInName.length)add('storage',/^(celulares|notebooks|tablets)$/.test(input.category || '')?[capacitiesInName.sort((a,b)=>parseFloat(b)-parseFloat(a))[0]]:capacitiesInName);}
 if(!attributes.ram)add('ram',[...input.name.matchAll(/\b(\d+)\s*gb\s*(?:de\s*)?(?:ram|ddr[345])\b/gi)].map(m=>m[1]+'gb'));
 if(!attributes.color){const colors=name.match(/\b(?:preto|preta|branco|branca|azul|verde|rosa|prata|dourado|dourada|grafite|roxo|roxa|vermelho|vermelha)\b/g) || [];add('color',colors.map(c=>({preta:'preto',branca:'branco',dourada:'dourado',roxa:'roxo',vermelha:'vermelho'}[c] || c)));}
 if(!attributes.voltage)add('voltage',/\bbivolt\b/.test(name)?['bivolt']:[...input.name.matchAll(/\b(110|115|120|127|220|230|240)\s*v\b/gi)].map(m=>m[1]));
 if(!attributes.size)add('size',[...input.name.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(mm|polegadas?|["″])/gi)].map(m=>m[1].replace(',','.')+(m[2].toLowerCase()==='mm'?'mm':'in')));
 const modelCodes=unique([...(attributes.model || []),...Array.from(input.name.matchAll(/\b(?:apple\s+watch\s+(?:series\s*)?(?:\d{1,2}|se|ultra(?:\s*\d)?)(?:\s*\d)?|iphone\s*\d{1,2}(?:e)?(?:\s+(?:pro max|pro|plus|mini))?|galaxy\s*[asz]\s*\d{1,2}(?:\s+(?:ultra|plus|fe))?|(?:\d{2}[a-z]{2,5}\d{3,6})(?:\/[a-z0-9-]+)?)\b/gi),m=>code(m[0]))]);
 add('edition',unique(name.match(/\b(?:ultra|pro|max|plus|mini|lite|cellular|gps)\b/g) || []));
 return {name,brand:identityText(input.brand || ''),category:input.category || '',gtins:unique(gtins),mpns:unique(mpns),models:modelCodes,attributes,condition:/\b(?:usado|usada|seminovo|seminova|recondicionado|renewed)\b/.test(name)?'used':'unknown'};
}
function capacities(value:string){return unique([...value.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(gb|tb)\b/gi)].map(m=>String(Number(m[1].replace(',','.'))*(m[2].toLowerCase()==='tb'?1024:1))+'gb'));}
export function compareProductIdentity(left:ProductIdentity,right:ProductIdentity):IdentityDecision {
 const conflicts:string[]=[],missing:string[]=[],reasons:string[]=[];
 const intersects=(a:string[],b:string[])=>a.some(v=>b.includes(v));
 if(left.category && right.category && left.category!==right.category)conflicts.push('Categorias diferentes');
 if(left.brand && right.brand && left.brand!==right.brand)conflicts.push('Marcas diferentes');
 if(left.condition!==right.condition)conflicts.push('Condições diferentes');
 for(const field of ['storage','ram','color','voltage','size','model']){
  const a=left.attributes[field] || [],b=right.attributes[field] || [];
  if(a.length && b.length && JSON.stringify(a)!==JSON.stringify(b))conflicts.push(`Atributo divergente: ${field}`);
  else if(Boolean(a.length)!==Boolean(b.length))missing.push(`Atributo ausente: ${field}`);
 }
 if(left.models.length && right.models.length && !intersects(left.models,right.models))conflicts.push('Modelos diferentes');
 // Modifiers are identity-bearing, even if present only in one title.
 if(JSON.stringify(left.attributes.edition || [])!==JSON.stringify(right.attributes.edition || []))conflicts.push('Edição ou conectividade diferente');
 if(left.gtins.length>1||right.gtins.length>1||left.mpns.length>1||right.mpns.length>1)conflicts.push('Identificadores ambíguos na ficha');
 const sameGtin=intersects(left.gtins,right.gtins),sameMpn=intersects(left.mpns,right.mpns) && Boolean(left.brand && left.brand===right.brand);
 if(left.gtins.length && right.gtins.length && !sameGtin)conflicts.push('GTINs diferentes');
 if(left.mpns.length && right.mpns.length && !intersects(left.mpns,right.mpns))conflicts.push('Códigos do fabricante diferentes');
 if(conflicts.length)return {relation:'different',reasons,conflicts,missing};
 if(sameGtin){reasons.push('GTIN válido idêntico e sem divergências explícitas');return {relation:'same',reasons,conflicts,missing};}
 if(sameMpn && !missing.length && left.models.length && right.models.length && intersects(left.models,right.models)){
  reasons.push('Marca, código do fabricante e modelo coincidem; atributos disponíveis conferidos');return {relation:'same',reasons,conflicts,missing};
 }
 const stop=new Set(['de','do','da','com','para','e','a','o','novo','nova']);
 const a=left.name.split(' ').filter(w=>w.length>1&&!stop.has(w)),b=new Set(right.name.split(' '));
 const overlap=a.filter(w=>b.has(w)).length/Math.max(a.length,1);
 const related=left.category && left.category===right.category && (overlap>=0.35 || sameMpn || intersects(left.models,right.models));
 if(related){reasons.push('Características próximas; identidade exata não comprovada');return {relation:'similar',reasons,conflicts,missing};}
 return {relation:'insufficient',reasons:['Informações insuficientes para confirmar correspondência'],conflicts,missing};
}
