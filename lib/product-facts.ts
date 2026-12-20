import { specHasValue, type Product } from "./product-model";

export type ProductFact = { label: string; value: string };
type Source = Pick<Product, "name" | "category" | "specs">;
type Rule = { label: string; read: (product: Source) => string | null };

/** Short visible name: whole segments of the store title, plus the model code when it fits. The full title stays in `title`/`alt`. */
export function displayName(value: string, max = 60): string {
  const clean = value.replace(/[\u200e\u200f]/g, "").replace(/^['’"\s]+/, "").replace(/\s+/g, " ").replace(/\s*–\s*/g, " - ").replace(/(?:,?\s*\bat[ée])?\s+,(?:\s*,)*/gi, ",").replace(/,\s*\/\s*,/g, ",").trim();
  if (clean.length <= max) return (clean.match(/\(/g)?.length ?? 0) > (clean.match(/\)/g)?.length ?? 0) ? `${clean})` : clean;
  const code = clean.match(/\s[-|(]\s*\(?([A-Z0-9][A-Z0-9./_-]{3,15})\)?$/)?.[1];
  const tail = code && /\d/.test(code) ? ` - ${code}` : "";
  const room = max - tail.length;
  let name = "";
  for (const part of (tail ? clean.slice(0, clean.lastIndexOf(code!)).replace(/[\s\-|(]+$/, "") : clean).split(/(?<=[^\d],)\s+|\s+(?=[-|]\s)/)) {
    const next = name ? `${name} ${part}` : part;
    if (next.replace(/,$/, "").length > room) break;
    name = next;
  }
  if (name.length < 24) {
    const cut = clean.slice(0, room + 1);
    name = cut.slice(0, cut.lastIndexOf(" ") > room / 2 ? cut.lastIndexOf(" ") : room);
  }
  name = name.replace(/[\s,.;:|(\-]+$/, "").replace(/\s+(?:com|de|da|do|e|em|para|sem|a|o)$/i, "");
  return name.toLowerCase().includes((code ?? "").toLowerCase()) ? name : name + tail;
}

const number = (value: string) => Number(value.replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", "."));
const decimal = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
/** First usable spec, in the order the slugs are listed. */
function spec(product: Source, ...slugs: RegExp[]): string | null {
  for (const slug of slugs) {
    const found = product.specs.find(item => slug.test(item.slug) && specHasValue(item.display) && item.display.trim() !== "—" && item.display.length <= 40);
    if (found) return found.display.replace(/[\u200e\u200f]/g, "").trim();
  }
  return null;
}
/** Reads a quantity and drops it when it falls outside what the category can have (the store sheets carry values such as "0 rpm"). */
function quantity(product: Source, unit: string, range: [number, number], slugs: RegExp[], inName?: RegExp): string | null {
  const valid = (raw?: string | null) => { const value = raw ? number(raw) : NaN; return value >= range[0] && value <= range[1] ? `${decimal(value)}${unit}` : null; };
  const named = inName && valid(product.name.match(inName)?.[1]);
  if (named) return named;
  for (const slug of slugs) for (const item of product.specs) if (slug.test(item.slug)) {
    const value = valid(item.display.match(/\d[\d.,]*/)?.[0]);
    if (value) return value;
  }
  return null;
}
const capitalize = (value: string) => { const text = value === value.toLocaleUpperCase("pt-BR") ? value.toLocaleLowerCase("pt-BR") : value; return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1); };
const yes = (product: Source, slug: RegExp, yesText: string, noText?: string) => { const value = spec(product, slug); return value === "Sim" ? yesText : value === "Não" ? noText ?? null : null; };
const has = (product: Source, pattern: RegExp) => pattern.test(product.name);
const voltage: Rule = { label: "Tensão", read: p => {
  if (has(p, /bivolt/i)) return "Bivolt";
  const named = p.name.match(/\b(110|127|220)\s*v\b/i)?.[1];
  if (named) return `${named} V`;
  const value = spec(p, /^(voltagem|tensao|tensao-v|denominacao-de-voltagem)$/);
  if (!value) return null;
  if (/bivolt|1[12]\d\D+220/i.test(value)) return "Bivolt";
  return /^(\d{3})\s*v(?:olts)?$/i.test(value) ? `${value.slice(0, 3)} V` : null;
} };
const color: Rule = { label: "Cor", read: p => { const value = spec(p, /^cor$/); return value && value.length <= 22 ? capitalize(value) : null; } };
const rule = (label: string, ...slugs: RegExp[]): Rule => ({ label, read: p => { const value = spec(p, ...slugs); return value && value.length <= 28 ? value : null; } });
const amount = (label: string, unit: string, range: [number, number], slugs: RegExp[], inName?: RegExp): Rule => ({ label, read: p => quantity(p, unit, range, slugs, inName) });
const inches = (slugs: RegExp[] = [/^tamanho-da-tela$/]): Rule => amount("Tela", '"', [1, 110], slugs, /\b(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:["”″]|''|polegadas|pol\b)/i);
const resolution: Rule = { label: "Resolução", read: p => {
  const named = p.name.match(/\b(8K|4K|UHD|QHD|WQHD|WUXGA|Full\s?HD|FHD|HD)\b/i)?.[1], raw = named || spec(p, /^resolucao$/, /^tipo-de-resolucao$/, /^resolucao-da-tela$/);
  if (!raw) return null;
  return /^(4\s?k|uhd)/i.test(raw) ? "4K" : /^(fhd|full)/i.test(raw) ? "Full HD" : raw.length <= 16 ? raw : null;
} };
const refresh = amount("Atualização", " Hz", [30, 600], [/^taxa-de-atualizacao$/, /^taxa-de-atualizacao-da-tela/], /\b(\d{2,3})\s*hz\b/i);
const power = (max: number): Rule => amount("Potência", " W", [20, max], [/^potencia$/, /^potencia-de-saida$/], /\b(\d{2,4}(?:\.\d{3})?)\s*w\b/i);
const installed: Rule = { label: "L × A × P", read: p => {
  const side = (name: string) => { const item = p.specs.find(s => s.slug === name || s.slug === `${name}-do-produto`); const match = item?.display.match(/^(\d+(?:[.,]\d+)?)\s*(cm|m)$/); if (!match) return null; const cm = number(match[1]) * (match[2] === "m" && number(match[1]) < 10 ? 100 : 1); return cm >= 5 && cm <= 250 ? cm : null; };
  const sides = [side("largura"), side("altura"), side("profundidade")];
  return sides.every(value => value != null) ? `${sides.map(value => decimal(value!)).join(" × ")} cm` : null;
} };

const rules: Record<string, Rule[]> = {
  televisoes: [inches(), resolution, { label: "Painel", read: p => { const value = `${p.name} ${spec(p, /^tecnologia-do-visor$/) || ""} ${spec(p, /^tipo-de-tela$/) || ""}`.match(/\b(OLED|QNED|Mini\s?LED|QLED|NanoCell|LED)\b/i)?.[1]; return value ? value.toUpperCase().replace("NANOCELL", "NanoCell") : null; } }, refresh, rule("Sistema", /^sistema-operacional$/, /^sistema-operativo$/)],
  monitores: [inches(), resolution, refresh, { label: "Painel", read: p => p.name.match(/\b(IPS|VA|OLED|TN)\b/)?.[1] || spec(p, /^tipo-de-painel$/) }, rule("Resposta", /^tempo-de-resposta$/)],
  celulares: [inches(), amount("Armazenamento", " GB", [16, 2048], [/^memoria-interna$/, /^capacidade-de-armazenamento/], /\b(64|128|256|512)\s*gb\b/i), amount("RAM", " GB", [1, 32], [/^memoria-ram$/, /^tamanho-instalado-da-memoria-ram$/], /\b(\d{1,2})\s*gb\s*(?:de\s*)?ram\b/i), amount("Bateria", " mAh", [1500, 12000], [/bateria/], /\b(\d[\d.]{3,5})\s*mah\b/i)],
  tablets: [inches(), rule("Armazenamento", /^armazenamento$/), rule("Processador", /^processador$/), color],
  notebooks: [inches(), { label: "Processador", read: p => p.name.match(/\b((?:Intel\s+)?(?:Core\s+(?:Ultra\s+)?[i\d]\w*(?:\s+N?\d{3,5}\w*)?|Celeron\s+\w+)|(?:AMD\s+)?Ryzen\s+\d(?:\s+\d{4}\w*)?|Apple\s+M\d|Snapdragon\s+\w+)/i)?.[1] || spec(p, /^linha-do-processador$/) }, amount("RAM", " GB", [2, 128], [/^tamanho-instalado-da-memoria-ram$/, /^capacidade-total-do-modulo-de-memoria-ram$/], /\b(\d{1,3})\s*gb\s*(?:de\s*)?(?:ram|l?p?ddr)/i), amount("SSD", " GB", [64, 4096], [/^capacidade-de-disco-ssd$/, /^tamanho-do-disco-rigido$/], /\b(128|256|512|1024)\s*gb\s*(?:ssd|nvme)/i)],
  geladeiras: [amount("Capacidade", " L", [40, 900], [/^capacidade-liquida-total$/, /^capacidade-total$/, /^capacidade$/], /\b(\d{2,3})\s*l(?:itros)?\b/i), { label: "Degelo", read: p => has(p, /frost\s?free/i) || /frost/i.test(spec(p, /^tipo-de-degelo$/, /^tecnologia-de-refrigeracao$/) || "") ? "Frost Free" : spec(p, /^tipo-de-degelo$/) }, amount("Portas", "", [1, 6], [/^quantidade-de-portas$/], /\b([1-4])\s*portas?\b/i), { label: "Inverter", read: p => has(p, /inverter/i) ? "Sim" : yes(p, /^com-tecnologia-inverter$/, "Sim", "Não") }, installed, voltage],
  fogoes: [{ label: "Bocas", read: p => p.name.match(/\b([2-6])\s*(?:bocas|queimadores)/i)?.[1] || spec(p, /^quantidade-de-bocas$/) }, { label: "Mesa", read: p => has(p, /mesa (?:de )?vidro|cook glass|neo glass/i) ? "Vidro" : has(p, /mesa (?:de )?inox/i) ? "Inox" : /vidro/i.test(spec(p, /^acabamento-da-mesa$/) || "") ? "Vidro" : /inox/i.test(spec(p, /^acabamento-da-mesa$/) || "") ? "Inox" : null }, amount("Forno", " L", [20, 150], [/^capacidade-em-volume-do-forno$/, /^capacidade-do-forno$/]), { label: "Acendimento", read: p => { const value = has(p, /sem acendimento/i) ? "Manual" : has(p, /acendimento aut/i) ? "Automático" : has(p, /manual/i) ? "Manual" : spec(p, /^tipo-de-ignicao$/, /^tipo-de-acendimento$/); return value && /autom|manual/i.test(value) ? value : null; } }, installed],
  "maquinas-de-lavar": [amount("Lava", " kg", [3, 30], [/^capacidade-da-maquina-de-lavar$/, /^capacidade-de-lavagem$/], /\b(\d{1,2}(?:,\d)?)\s*(?:\/\s*\d{1,2}\s*)?kg\b/i), { label: "Seca", read: p => spec(p, /^e-lavadora-e-secadora$/) === "Sim" || has(p, /lava e seca/i) ? quantity(p, " kg", [2, 20], [/^capacidade-de-secagem$/]) : null }, { label: "Abertura", read: p => { const value = spec(p, /^tipo-de-carga$/); return value && /frontal|superior/i.test(value) ? value : null; } }, amount("Programas", "", [2, 40], [/^quantidade-de-programas-de-lavagem$/], /\b(\d{1,2})\s*programas/i), installed, voltage],
  "ar-condicionado": [{ label: "Capacidade", read: p => { const value = quantity(p, "", [5000, 80000], [/^energia-de-resfriamento$/, /^capacidade-de-refrigeracao$/], /\b(\d{1,2}\.?\d{3})\s*btu/i); return value ? `${value} BTUs` : null; } }, { label: "Ciclo", read: p => has(p, /quente|q\/?f\b/i) ? "Quente e frio" : spec(p, /^tipo-de-climatizacao$/) }, { label: "Tipo", read: p => has(p, /port[aá]til/i) ? "Portátil" : has(p, /janela/i) ? "Janela" : has(p, /split|windfree/i) || /split/i.test(spec(p, /^tipo-de-ar-condicionado$/) || "") ? "Split" : null }, { label: "Inverter", read: p => has(p, /inverter/i) ? "Sim" : yes(p, /^com-tecnologia-inverter$/, "Sim", "Não") }, voltage],
  cafeteiras: [{ label: "Tipo", read: p => has(p, /espresso|expresso/i) ? "Espresso" : has(p, /c[aá]psula/i) ? "Cápsula" : /filtro|coador|gota/i.test(spec(p, /^tipos?-de-cafeteira$/) || "") ? "De filtro" : null }, power(2500), { label: "Água", read: p => { const value = spec(p, /^capacidade-de-agua$/) || spec(p, /^capacidade$/); return value && /^\d[\d.,]*\s*(ml|mililitros|millilitros|l|litros)$/i.test(value) && !(number(value.match(/[\d.,]+/)![0]) > 2.5 && /\s*l(itros)?$/i.test(value)) ? value.replace(/millilitros|mililitros|ml$/i, "mL").replace(/litros$/i, "L") : null; } }, { label: "Xícaras", read: p => quantity(p, "", [1, 60], [/^capacidade-de-canecas$/], /\b(\d{1,2})\s*x[ií]caras/i) }, voltage],
  "energia-e-protecao": [amount("Potência", " VA", [200, 20000], [/^capacidade-aparente$/, /^potencia-pico$/], /\b(\d[\d.]{2,5})\s*va\b/i), { label: "Forma de onda", read: p => has(p, /senoidal/i) ? "Senoidal" : null }, amount("Tomadas", "", [1, 20], [/^quantidade-de-tomadas$/], /\b(\d{1,2})x?\s*tomadas/i), voltage],
  perifericos: [amount("Sensor", " DPI", [200, 60000], [/^resolucao-do-sensor$/, /^sensibilidade$/], /\b(\d[\d.]{2,6})\s*dpi\b/i), { label: "Conexão", read: p => has(p, /sem fio|wireless/i) ? "Sem fio" : spec(p, /^e-sem-fio$/) === "Sim" ? "Sem fio" : spec(p, /^e-sem-fio$/) === "Não" || spec(p, /^com-fio$/) === "Sim" ? "Com fio" : null }, amount("Botões", "", [1, 30], [/^quantidade-de-botoes$/], /\b(\d{1,2})\s*bot[oõ]es/i), color],
  "fones-de-ouvido": [rule("Formato", /^colocacao-na-orelha$/, /^formato-do-fone-de-ouvido$/), { label: "Conexão", read: p => has(p, /sem fio|bluetooth|wireless|tws/i) || spec(p, /^e-sem-fio$/) === "Sim" ? "Sem fio" : spec(p, /^e-sem-fio$/) === "Não" ? "Com fio" : null }, { label: "Cancelamento de ruído", read: p => has(p, /cancelamento de ru|\bANC\b/i) ? "Sim" : yes(p, /^com-cancelamento-de-ruido$/, "Sim", "Não") }, color],
  liquidificador: [power(3000), amount("Jarra", " L", [0.3, 25], [/^capacidade-total$/, /^capacidade$/], /\b(\d{1,2}(?:,\d{1,2})?)\s*l(?:itros)?\b/i), rule("Velocidades", /^quantidade-de-velocidades$/), rule("Material da jarra", /^material-da-jarra$/), voltage],
  "micro-ondas": [amount("Capacidade", " L", [10, 60], [/^capacidade-em-volume$/, /^capacidade$/], /\b(\d{2})\s*l(?:itros)?\b/i), power(2500), { label: "Grill", read: p => yes(p, /^com-grill$/, "Sim", "Não") }, voltage],
  "aspirador-de-po": [power(4000), amount("Reservatório", " L", [0.1, 80], [/^capacidade-em-volume$/]), { label: "Alimentação", read: p => yes(p, /^e-sem-fio$/, "Sem fio", "Com fio") }, voltage],
  armazenamento: [{ label: "Capacidade", read: p => p.name.match(/\b(\d+\s?(?:GB|TB))\b/i)?.[1] || spec(p, /^capacidade$/) }, rule("Interface", /^interface$/), rule("Leitura", /^velocidade-de-leitura$/), rule("Gravação", /^velocidade-de-gravacao$/)],
  "escritorio-e-cadeiras": [amount("Suporta", " kg", [40, 300], [/^capacidade-de-peso$/, /^peso-maximo-suportado$/], /at[eé]\s*(\d{2,3})\s*kg/i), { label: "Reclinável", read: p => yes(p, /^com-encosto-reclinavel$/, "Sim", "Não") }, color],
  "componentes-de-computador": [{ label: "Potência", read: p => has(p, /\bfonte\b/i) ? quantity(p, " W", [100, 2500], [/^potencia-de-saida$/, /^potencia$/], /\b(\d{3,4})\s*w\b/i) : null }, rule("Certificação", /^certificacao-de-eficiencia$/), { label: "Memória", read: p => has(p, /mem[oó]ria/i) ? spec(p, /^capacidade-total-do-modulo-de-memoria-ram$/, /^capacidade$/) : null }, rule("Tipo", /^tipo-de-memoria$/), rule("Gabinete", /^formato-do-gabinete$/, /^tipo-de-estrutura$/), rule("Refrigeração", /^tipo-de-refrigeracao$/), color],
  "consoles-e-controles": [rule("Plataforma", /^plataforma$/), { label: "Armazenamento", read: p => `${p.name} ${spec(p, /^armazenamento$/) || ""}`.match(/\b(\d+)\s?(GB|TB)\b/i)?.slice(1).join(" ") ?? null }, { label: "Conexão", read: p => yes(p, /^e-sem-fio$/, "Sem fio", "Com fio") }, color],
  "audio-e-video": [{ label: "Conexão", read: p => spec(p, /^conexao$/, /^tipos-de-conexoes$/) }, power(5000), rule("Captação", /^padroes-polares$/), color],
  impressoras: [rule("Impressão", /^tecnologia-de-impressao$/), { label: "Cores", read: p => { const value = spec(p, /^tipo-de-impressao$/); return value === "Cor" ? "Colorida" : value; } }, { label: "Wi-Fi", read: p => yes(p, /^com-wi-fi$/, "Sim", "Não") }],
  smartwatches: [{ label: "Bateria", read: p => { const value = spec(p, /^duracao-da-bateria$/); return value && /\d\s*(h|horas|dias)$/i.test(value) ? value : null; } }, { label: "GPS", read: p => yes(p, /^com-gps$/, "Sim", "Não") }, color],
  computadores: [{ label: "Processador", read: p => p.name.match(/\b(i[3579]-\w+|Ryzen \d \w+|Chip M\d)\b/i)?.[1].replace(/^chip /i, "Apple ") || spec(p, /^linha-do-processador$/) }, rule("RAM", /^memoria-ram$/), rule("Armazenamento", /^armazenamento$/)],
};
const general: Rule[] = [rule("Capacidade", /^capacidade$/), power(6000), voltage, color];

/** Key specs shown as separate fields in cards and comparison tables. A field without a trustworthy value is left out, never guessed. */
export function productFacts(product: Source, max = 4): ProductFact[] {
  return (rules[product.category] ?? general).map(({ label, read }) => ({ label, value: read(product)?.trim() || "" })).filter(fact => fact.value).slice(0, max);
}
