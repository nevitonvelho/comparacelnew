import { load } from "cheerio";
import type { AdminSpec } from "./admin-model";

type Source = { name: string; description: string; brand: string; mpn: string; productUrl: string };
type Evidence = { slug: string; field: "title" | "description"; text: string; sourceUrl: string };
export function extractAwinSpecifications(row: Source, category: string) {
  const clean = (value: string) => load(`<div>${value}</div>`).text().replace(/\s+/g, " ").trim();
  const title = clean(row.name), description = clean(row.description);
  const specs: AdminSpec[] = [], evidence: Evidence[] = [];
  function add(slug: string, name: string, pattern: RegExp, options: { unit?: string; number?: boolean; titleOnly?: boolean; value?: (match: RegExpMatchArray) => string } = {}) {
    for (const [field, text] of [["title", title], ...(!options.titleOnly ? [["description", description]] : [])] as [Evidence["field"], string][]) {
      const match = text.match(pattern);
      if (!match) continue;
      // A feature mentioned as absent, unsupported or sold separately is not evidence.
      const before = text.slice(Math.max(0, (match.index ?? 0) - 45), match.index).toLowerCase();
      if (/(?:sem|n[aã]o (?:possui|inclui|suporta|tem|acompanha)|incompat[ií]vel com)\s+(?:[\p{L}-]+\s+){0,3}$/u.test(before)) continue;
      if (["memoria-ram", "armazenamento"].includes(slug) && /(?:at[eé]|suporta|compat[ií]vel com|expans[ií]vel (?:a|para))\s*$/i.test(before)) continue;
      const value = options.value ? options.value(match) : match[1] ?? match[0];
      if (!value || value.length > 2000 || specs.some(spec => spec.slug === slug)) return;
      const numeric = options.number ? Number(value.replace(",", ".")) : null;
      if (options.number && (!Number.isFinite(numeric) || numeric! <= 0)) return;
      specs.push({ slug, name, group: "Especificações", type: options.number ? "number" : "text", value: options.number ? String(numeric) : value.trim(), unit: options.unit ?? "", higherIsBetter: null, order: specs.length });
      evidence.push({ slug, field, text: match[0], sourceUrl: row.productUrl });
      return;
    }
  }
  const display = ["monitores", "televisoes", "notebooks", "celulares", "tablets", "smartwatches"].includes(category);
  if (display) {
    add("tamanho-da-tela", "Tamanho da tela", /\b(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:["'´”]|polegadas\b)/i, { number: true, unit: "pol", titleOnly: true });
    add("tamanho-da-tela", "Tamanho da tela", /tela\s*(?:de\s+)?(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:["”]|polegadas\b)/i, { number: true, unit: "pol" });
    add("resolucao", "Resolução", /\b(\d{3,4}\s*[x×]\s*\d{3,4}|Full\s*HD\+?|FHD\+?|WUXGA|QHD\+?|WQHD|UHD|4K|8K|HD\+)\b/i, { titleOnly: true });
    add("resolucao", "Resolução", /resolu[cç][aã]o\s*(?:de|:)?\s*(\d{3,4}\s*[x×]\s*\d{3,4}|Full\s*HD|QHD|4K|8K)\b/i);
    add("tecnologia-da-tela", "Tecnologia da tela", /\b(QD-OLED|OLED|QLED|Mini[ -]LED|NanoCell|Fast IPS|IPS|VA|TN|AMOLED|Super Retina XDR)\b/i, { titleOnly: true });
    add("taxa-de-atualizacao", "Taxa de atualização", /\b(\d{2,3})\s*Hz\b/i, { number: true, unit: "Hz", titleOnly: true });
  }
  if (category === "monitores") {
    add("tempo-de-resposta", "Tempo de resposta anunciado", /\b(\d+(?:[.,]\d+)?)\s*ms\b/i, { number: true, unit: "ms", titleOnly: true });
    add("formato-da-tela", "Formato da tela", /\b(Curvo|Plana|Plano|Ultrawide)\b/i, { titleOnly: true });
    add("sincronizacao-adaptativa", "Sincronização adaptativa", /\b(Adaptive[ -]Sync|FreeSync(?: Premium(?: Pro)?)?|G-Sync(?: Compatible| Comp)?)\b/i, { titleOnly: true });
  }
  if (["notebooks", "celulares", "tablets", "computadores"].includes(category)) {
    add("memoria-ram", "Memória RAM", /\b(\d+)\s*GB\s*(?:de\s+)?(?:mem[oó]ria\s+)?RAM\b/i, { number: true, unit: "GB" });
    add("memoria-ram", "Memória RAM", /\b(?:mem[oó]ria\s+RAM|RAM)\s*(?:de|:)?\s*(\d+)\s*GB\b/i, { number: true, unit: "GB" });
    add("processador", "Processador", /\b((?:Intel\s+)?Core\s+(?:Ultra\s+)?(?:i[3579]|[3579])(?:[ -](?!\d+(?:GB|TB)\b)\d{2,5}[A-Z]{0,3})?|(?:AMD\s+)?Ryzen\s+[3579](?:[ -](?!\d+(?:GB|TB)\b)\d{3,5}[A-Z]{0,3})?|Snapdragon\s+[A-Z0-9]+(?:\s+(?:Gen\s+\d|Elite|Plus))?)\b/i, { titleOnly: true });
    if (/\b(?:MacBook|iPad|iMac|Mac Mini|Mac Studio)\b/i.test(title)) add("processador", "Processador", /\b(M[1-9](?:\s+(?:Pro|Max|Ultra))?)\b/i, { titleOnly: true });
    if (/\b(?:iPhone|iPad)\b/i.test(title)) add("processador", "Processador", /\b(A\d{2}(?:\s+Pro)?)\b/i, { titleOnly: true });
    add("sistema-operacional", "Sistema operacional", /\b(Windows\s+(?:10|11)(?:\s+(?:Home|Pro))?|Linux|KeepOS|ChromeOS|macOS|Android\s*\d*(?:\.\d+)?|iPadOS\s*\d*)\b/i, { titleOnly: true });
    add("placa-de-video", "Placa de vídeo", /\b((?:GeForce\s+)?RTX\s*\d{4}(?:\s*(?:Ti|SUPER))?|(?:GeForce\s+)?GTX\s*\d{4}(?:\s*Ti)?|Radeon\s+RX\s*\d{4}(?:\s*XT)?)\b/i, { titleOnly: true });
  }
  if (["notebooks", "computadores"].includes(category)) {
    add("armazenamento", "Armazenamento", /\b(?:SSD|HD)\s*(\d+(?:[.,]\d+)?\s*(?:GB|TB))\b/i);
    add("armazenamento", "Armazenamento", /\b(\d+(?:[.,]\d+)?\s*(?:GB|TB))\s*(?:de\s+)?SSD\b/i);
  }
  if (["celulares", "tablets"].includes(category)) {
    add("armazenamento", "Armazenamento anunciado", /\b(\d+\s*(?:GB|TB))\b(?!\s*(?:(?:de\s+)?mem[oó]ria\s+)?RAM)/i, { titleOnly: true });
    add("camera-principal", "Câmera anunciada", /c[aâ]mera(?:\s+(?:traseira|principal|dupla|tripla))?\s*(?:de\s+)?(\d+(?:[.,]\d+)?)\s*MP\b/i, { number: true, unit: "MP", titleOnly: true });
  }
  if (category === "armazenamento" || category === "componentes-de-computador" && /^mem[oó]ria/i.test(title)) {
    add("capacidade", "Capacidade", /\b(\d+(?:[.,]\d+)?\s*(?:GB|TB))\b/i, { titleOnly: true });
    add("interface", "Interface", /\b(PCIe\s*[345](?:\.0)?|SATA\s*(?:III|3)?|USB[ -]C|USB\s*[23](?:\.[012])?)\b/i, { titleOnly: true });
    add("formato", "Formato", /\b(M\.2\s*(?:22\d{2})?|2[.,]5\s*["'´]|3[.,]5\s*["'´]|SDXC|microSDXC|microSD)\b/i, { titleOnly: true });
    add("protocolo", "Protocolo", /\b(NVMe)\b/i, { titleOnly: true });
    add("velocidade-de-leitura", "Velocidade de leitura anunciada", /leitura\s*(?:de|:|at[eé])?\s*(\d+)\s*MB\/s/i, { number: true, unit: "MB/s", titleOnly: true });
    add("velocidade-de-gravacao", "Velocidade de gravação anunciada", /grava[cç][aã]o\s*(?:de|:|at[eé])?\s*(\d+)\s*MB\/s/i, { number: true, unit: "MB/s", titleOnly: true });
  }
  if (category === "componentes-de-computador") {
    if (/^processador/i.test(title)) add("processador", "Processador", /\b((?:Intel\s+)?Core\s+i[3579](?:[ -][A-Z0-9]+)?|(?:AMD\s+)?Ryzen\s+[3579](?:[ -][A-Z0-9]+)?|Intel\s+(?:Xeon|Pentium|Celeron)\s+[A-Z0-9-]+)\b/i, { titleOnly: true });
    add("tipo-de-memoria", "Tipo de memória", /\b(GDDR[567](?:X)?|DDR[345])\b/i, { titleOnly: true });
    add("frequencia", "Frequência anunciada", /\b(\d{3,5})\s*MHz\b/i, { number: true, unit: "MHz", titleOnly: true });
    add("socket", "Socket", /\b(LGA\s*\d{3,4}|AM[345])\b/i, { titleOnly: true });
    add("nucleos", "Núcleos", /\b(\d+)\s*n[uú]cleos\b/i, { number: true, titleOnly: true });
    add("threads", "Threads", /\b(\d+)\s*threads\b/i, { number: true, titleOnly: true });
    if (/^placa de v[ií]deo/i.test(title)) add("memoria-de-video", "Memória de vídeo", /\b(\d+)\s*GB\b/i, { number: true, unit: "GB", titleOnly: true });
    if (/^fonte/i.test(title)) add("certificacao", "Certificação", /\b(80\s*(?:PLUS|Plus)\s*(?:Bronze|Gold|Platinum|Titanium|White)|Cybenetics\s*(?:Bronze|Gold|Platinum))\b/i, { titleOnly: true });
    add("chipset", "Chipset", /\bchipset\s+([A-Z]\d{2,3}[A-Z]?)\b/i, { titleOnly: true });
    add("formato-da-placa", "Formato da placa", /\b(Micro[ -]ATX|mATX|Mini[ -]ITX|E-ATX|ATX)\b/i, { titleOnly: true });
    if (/^gabinete/i.test(title)) add("formato-do-gabinete", "Formato do gabinete", /\b(Mid[ -]Tower|Full[ -]Tower|Mini[ -]Tower)\b/i, { titleOnly: true });
    if (/^(?:air cooler|water ?cooler)/i.test(title)) add("tamanho-do-cooler", "Dimensão anunciada do cooler", /\b(\d{2,3})\s*mm\b/i, { number: true, unit: "mm", titleOnly: true });
  }
  if (category === "rede-e-conectividade") {
    add("velocidade-de-rede", "Velocidade anunciada", /\b(\d+(?:[.,]\d+)?)\s*(?:Mbps|mbps)\b/, { number: true, unit: "Mbps", titleOnly: true });
    add("portas", "Quantidade de portas anunciada", /\b(\d+)\s*portas\b/i, { number: true, titleOnly: true });
    add("alimentacao-poe", "Alimentação PoE", /\b(PoE\+{0,2})\b/i, { titleOnly: true });
    add("bandas", "Bandas", /\b(Tri[ -]Band|Dual[ -]Band|Quad[ -]Band)\b/i, { titleOnly: true });
  }
  if (category === "perifericos") {
    add("sensibilidade", "Sensibilidade anunciada", /\b(\d{3,5})\s*DPI\b/i, { number: true, unit: "DPI", titleOnly: true });
    add("botoes", "Quantidade de botões", /\b(\d+)\s*bot[oõ]es\b/i, { number: true, titleOnly: true });
    add("layout", "Layout", /\b(ABNT2|ABNT|ANSI|US)\b/, { titleOnly: true });
    add("switch", "Switch do teclado", /\bSwitch(?:es)?\s+((?:Outemu|Cherry|Gateron|Kailh|Redragon)\s+\w+|Blue|Red|Brown)\b/i, { titleOnly: true });
  }
  if (category === "fones-de-ouvido") {
    add("drivers", "Diâmetro dos drivers", /\b(?:drivers?|neod[ií]mio)\s*(?:de\s+)?(\d+)\s*mm\b/i, { number: true, unit: "mm", titleOnly: true });
    add("autonomia", "Autonomia anunciada", /\b((?:at[eé]\s+)?\d+\s*(?:horas|h)\s*(?:de bateria)?)\b/i, { titleOnly: true });
    add("canais", "Canais de áudio", /\b(7\.1|5\.1)\b/, { titleOnly: true });
    add("impedancia", "Impedância", /imped[aâ]ncia\s*(?:de|:)?\s*(\d+)\s*(?:ohms?|Ω)/i, { number: true, unit: "ohms" });
    add("cancelamento-de-ruido", "Cancelamento de ruído anunciado", /\b(Cancelamento (?:Ativo )?de Ru[ií]do|ANC)\b/i, { titleOnly: true });
  }
  if (category === "impressoras") {
    add("tecnologia-de-impressao", "Tecnologia de impressão", /\b(Laser|Jato de Tinta|Tanque de Tinta|Matricial|3D)\b/i, { titleOnly: true });
    add("velocidade-de-impressao", "Velocidade de impressão anunciada", /\b(\d+)\s*PPM\b/i, { number: true, unit: "ppm", titleOnly: true });
    add("formato-de-papel", "Formato de papel anunciado", /\b(A[345])\b/, { titleOnly: true });
  }
  if (category === "escritorio-e-cadeiras") {
    add("capacidade-de-peso", "Capacidade de peso anunciada", /\b(?:at[eé]|suporta)\s*(\d+)\s*kg\b/i, { number: true, unit: "kg", titleOnly: true });
    add("capacidade-de-peso", "Capacidade de peso anunciada", /(?:suporta|peso m[aá]ximo|capacidade de peso)\s*(?:at[eé]|de|:)?\s*(\d+)\s*kg\b/i, { number: true, unit: "kg" });
    add("ajuste-dos-bracos", "Ajuste dos braços", /bra[cç]os?\s*(?:de\s+)?(\dD)\b/i, { titleOnly: true });
    add("revestimento", "Revestimento anunciado", /\b(Couro Sint[eé]tico|Tecido|Suede|Mesh)\b/i, { titleOnly: true });
    add("estrutura", "Material anunciado da estrutura", /\b(Nylon|A[cç]o Cromado|Madeira MDF|MDF)\b/i, { titleOnly: true });
    add("reclinacao", "Reclinação anunciada", /\b(Reclin[aá]vel)\b/i, { titleOnly: true });
  }
  if (["audio-e-video", "componentes-de-computador", "liquidificador", "aspirador-de-po"].includes(category)) add("potencia", "Potência anunciada", /\b(\d+)\s*W(?:\s*RMS)?\b/i, { number: true, unit: "W", titleOnly: true });
  if (category === "ar-condicionado") add("capacidade-de-refrigeracao", "Capacidade de refrigeração", /\b(\d{1,2}[.,]\d{3}|\d{4,6})\s*BTU(?:s)?\b/i, { number: true, unit: "BTU", titleOnly: true, value: match => match[1].replace(/[.,]/g, "") });
  if (category === "energia-e-protecao") add("capacidade-aparente", "Potência aparente anunciada", /\b(\d{3,5})\s*VA\b/i, { number: true, unit: "VA", titleOnly: true });
  if (category === "smartwatches") {
    add("tamanho-da-caixa", "Tamanho da caixa", /\b(\d{2})\s*mm\b/i, { number: true, unit: "mm", titleOnly: true });
    add("material-da-caixa", "Material da caixa", /\b(Alum[ií]nio|Tit[aâ]nio|A[cç]o Inoxid[aá]vel)\b/i, { titleOnly: true });
    add("conectividade-celular", "Conectividade celular anunciada", /\b(Cellular)\b/i, { titleOnly: true });
    add("gps", "GPS", /\b(GPS)\b/i, { titleOnly: true });
  }
  if (category === "cameras-e-drones") {
    add("resolucao", "Resolução anunciada", /\b(Full HD|1080p|720p|2K|4K|\d+(?:[.,]\d+)?\s*MP)\b/i, { titleOnly: true });
    add("quadros-por-segundo", "Quadros por segundo anunciados", /\b(\d{2,3})\s*FPS\b/i, { number: true, unit: "fps", titleOnly: true });
  }
  if (category === "consoles-e-controles") {
    add("plataforma", "Plataforma anunciada", /\b(Nintendo Switch(?:\s*2)?|Xbox Series X\/S|Xbox Series [XS]|Xbox One|PS[345]|PlayStation\s*[345])\b/i, { titleOnly: true });
    if (/^console/i.test(title)) add("armazenamento", "Armazenamento anunciado", /\b(\d+\s*(?:GB|TB))\b/i, { titleOnly: true });
  }
  if (category === "audio-e-video" && /^microfone/i.test(title)) add("padrao-polar", "Padrão polar anunciado", /\b(Supercardioide|Cardi[oó]ide|Unidirecional|Omnidirecional)\b/i, { titleOnly: true });
  add("bluetooth", "Bluetooth", /\b(Bluetooth(?:\s*\d(?:[.,]\d)?)?)\b/i, { titleOnly: true });
  add("bluetooth", "Bluetooth", /\b(Bluetooth\s*\d(?:[.,]\d)?)\b/i);
  add("wi-fi", "Wi-Fi", /\b(Wi[ -]?Fi(?:\s*(?:[567](?:E)?|802\.11[a-z]+))?)\b/i, { titleOnly: true });
  add("wi-fi", "Wi-Fi", /\b(Wi[ -]?Fi\s*(?:[567](?:E)?|802\.11[a-z]+))\b/i);
  add("conexao", "Conexão anunciada", /\b(USB[ -]C|USB[ -]A|USB(?:\s*[23](?:\.[012])?)?|Wireless|Sem Fio|Com Fio|P[23]|XLR|3[.,]5\s*mm)\b/i, { titleOnly: true });
  add("hdmi", "HDMI", /\b(HDMI(?:\s*[12](?:\.[012])?)?)\b/i, { titleOnly: true });
  add("displayport", "DisplayPort", /\b(DisplayPort(?:\s*1\.[24])?)\b/i, { titleOnly: true });
  add("protecao", "Proteção anunciada", /\b(IP\d{2})\b/i, { titleOnly: true });
  add("tensao", "Tensão", /\b(Bivolt|127\s*V|110\s*V|220\s*V)\b/i, { titleOnly: true });
  add("cor", "Cor anunciada", /\b(Preto|Preta|Branco|Branca|Cinza|Prateado|Prateada|Azul|Vermelho|Vermelha|Rosa|Ros[eé]|Verde|Roxo|Roxa|Estelar|Laranja)(?:\s+(?:e|com)\s+(?:Preto|Preta|Branco|Branca|Cinza|Azul|Vermelho|Vermelha|Verde))?\b/i, { titleOnly: true, value: match => match[0] });
  return { specs, evidence };
}
