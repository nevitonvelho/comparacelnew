import type { Spec } from './product-model';
const comparableFields: [RegExp,string][] = [
  [/^(peso|peso-do-item|peso-do-produto|peso-do-aparelho)$/,'Peso'],
  [/^(memoria-ram|memoria-ram-instalada|tamanho-da-memoria-ram)$/,'Memória RAM'],
  [/^(armazenamento|armazenamento-interno|memoria-interna|capacidade-de-armazenamento(?:-d[ae]-memoria)?)$/,'Armazenamento'],
  [/^(capacidade-da-bateria|bateria-capacidade|capacidade-de-carga-da-bateria)$/,'Capacidade da bateria'],
];
function quantity(spec: Spec, field: string) {
  if(spec.number===null || !Number.isFinite(spec.number))return null;
  const unit=(spec.unit?.trim() || spec.display.replace(/^[\s+−-]*[\d.,]+\s*/, '')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,'');
  const weights:Record<string,number>={g:1,grama:1,gramas:1,kg:1000,quilograma:1000,quilogramas:1000};
  const storage:Record<string,number>={mb:1/1024,gb:1,tb:1024};
  const battery:Record<string,number>={mah:1,ah:1000};
  const factor=(field==='Peso'?weights:field==='Capacidade da bateria'?battery:storage)[unit];
  return factor===undefined?null:spec.number*factor;
}
// Conflicting declarations are withheld; never guess which source/unit is right.
// Distinct fields such as gross/package weight are deliberately not conflated.
export function reconcilePublicSpecs(specs: Spec[]) {
  const rejected=new Set<Spec>(),warnings:string[]=[];
  for(const [pattern,name]of comparableFields){
    const candidates=specs.filter(spec=>pattern.test(spec.slug)).map(spec=>({spec,value:quantity(spec,name)})).filter((item):item is {spec:Spec;value:number}=>item.value!==null);
    if(candidates.length>1 && candidates.some(item=>Math.abs(item.value-candidates[0].value)>Math.max(0.000001,Math.abs(candidates[0].value)*0.001))){
      for(const {spec}of candidates)rejected.add(spec);
      warnings.push(`${name}: há valores divergentes no cadastro. Confirme a informação na ficha do fabricante.`);
    }
  }
  return {specs:specs.filter(spec=>!rejected.has(spec)),warnings};
}

/**
 * Store pages sometimes leak inline scripts and "Ver mais" widgets into captured
 * spec values (Amazon's product overview is the usual source). Strip them, and
 * the duplicated text those widgets render, before a value reaches any page.
 */
export function cleanSpecDisplay(raw: string): string {
  let value = raw.replace(/\s+/g, " ").trim();
  // Scripts, inline CSS and rating widgets are never a specification.
  if (/\bde 5 estrelas\b/i.test(value) || /^[.#]?[\w-]+(?:\s+[.#]?[\w-]+)*\s*\{[^}]*:[^}]*;/.test(value)) return "";
  const widget = /\(function\s*\(|Ver (?:mais|menos)\s*$/i.test(value);
  for (let guard = 0; guard < 10; guard++) {
    const start = value.search(/\(function\s*\(/);
    if (start < 0) break;
    const tail = value.slice(start);
    const end = tail.search(/\}\s*\)\s*\)\s*;|\}\s*\)\s*\(\s*\)\s*;/);
    if (end < 0) { value = value.slice(0, start); break; }
    const close = tail.slice(end).match(/^\}\s*\)\s*(?:\)|\(\s*\))\s*;/)![0].length;
    value = (value.slice(0, start) + " " + tail.slice(end + close)).replace(/\s+/g, " ").trim();
  }
  value = value.replace(/\s*(?:…|\.\.\.)?\s*Ver (?:mais|menos)\s*$/i, "").replace(/^[\s;,]+|[\s;,]+$/g, "");
  // Expandable widgets render the full text and then a truncated copy; keep the first copy.
  if (widget) {
    const lead = value.slice(0, 40);
    const again = lead.length === 40 ? value.indexOf(lead, 40) : -1;
    if (again > 0) value = value.slice(0, again).replace(/[\s,;]+$/, "");
  }
  if (/function\s*\(|=>|document\.|window\.|\bvar\s+\w+|P\.when\(|\.declarative\(|ue\.count\(/.test(value)) return "";
  return value;
}
