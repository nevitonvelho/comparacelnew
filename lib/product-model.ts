export type Spec = {
  key: string; slug: string; name: string; group: string; order: number;
  display: string; unit?: string; number: number | null; higherIsBetter: boolean | null;
};
export type Offer = { variantName?: string; id: string; storeId?: string; priceUpdatedAt?: string; priceCondition?: "pix" | "standard"; priceFrom?: boolean; store: string; url: string | null; price: number | null; available: boolean };
export type Product = {
  identityReviewRequired?: boolean;
  qualityWarnings?: string[];
  familyGrouped?: boolean;
  updatedAt?: string;
  specCount?: number;
  aliases?: string[];
  id: string; name: string; brand: string; category: string; score: string;
  price: number | null; imageUrl: string | null; label: string; specs: Spec[];
  seoSections?: { heading: string; body: string }[]; seoLinks?: { path: string; label: string }[]; imageAlt?: string; description?: string; metaTitle?: string; /** Title written in the panel, only when a person changed it there. */ searchTitle?: string; metaDescription?: string; seoTags?: string[];
  offers: Offer[]; highlights: { kind: string; text: string }[];
};
export const categoryNames: Record<string, string> = {
  celulares: "Celulares", notebooks: "Notebooks", televisoes: "Televisões",
  geladeiras: "Geladeiras", "ar-condicionado": "Ar-condicionado", "maquinas-de-lavar": "Máquinas de lavar",
  fogoes: "Fogões", "micro-ondas": "Micro-ondas", "fones-de-ouvido": "Fones de ouvido",
  "aspirador-de-po": "Aspiradores de pó", cafeteiras: "Cafeteiras", perifericos: "Periféricos", "escritorio-e-cadeiras": "Escritório e cadeiras",
  "audio-e-video": "Áudio e vídeo", "cameras-e-drones": "Câmeras e drones", "energia-e-protecao": "Energia e proteção",
};
export const money = (price: number) => price.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function comparisonSlug(ids: string[]) { return [...ids].sort().join("-vs-"); }
export function selectProduct(current: string[], product: Product, products: Product[]): { ids: string[]; error: string | null } {
  if (current.includes(product.id)) return { ids: current.filter(id => id !== product.id), error: null };
  if (current.length >= 2) return { ids: current, error: "Você já escolheu dois produtos. Remova um para trocar." };
  const first = products.find(item => item.id === current[0]);
  if (first && first.category !== product.category) return { ids: current, error: "Escolha dois produtos da mesma categoria para comparar." };
  return { ids: [...current, product.id], error: null };
}
export function specHasValue(value: string | undefined) {
  return Boolean(value?.trim() && !/^(?:—|-|n\/?a|n[aã]o (?:informad[oa]|cadastrad[oa])|sem informa[cç][aã]o)$/i.test(value.trim()));
}
function specUnit(spec: Spec) {
  return (spec.unit?.trim() || spec.display.replace(/^[\s+−-]*[\d.,]+\s*/, '')).normalize('NFKC').trim().toLowerCase().replace(/\s+/g,'');
}
export function comparisonRows(a: Product, b: Product) {
  // A field may have been imported under different section names. Match its
  // stable slug, and never choose arbitrarily when that slug repeats in a ficha.
  const fieldKey = (spec: Spec) => spec.slug && spec.slug !== '—' ? spec.slug : spec.key;
  const keys = new Map([...a.specs, ...b.specs].map(spec => [fieldKey(spec), spec]));
  return [...keys.entries()].sort(([,x], [,y]) => x.group.localeCompare(y.group, "pt-BR") || x.order - y.order || x.name.localeCompare(y.name, "pt-BR")).map(([key,spec]) => {
    const lefts = a.specs.filter(item => fieldKey(item) === key), rights = b.specs.filter(item => fieldKey(item) === key);
    const left = lefts.length === 1 ? lefts[0] : undefined, right = rights.length === 1 ? rights[0] : undefined;
    let winner: "a" | "b" | null = null;
    if (specHasValue(left?.display) && specHasValue(right?.display) && left?.number != null && right?.number != null && Number.isFinite(left.number) && Number.isFinite(right.number) && specUnit(left) === specUnit(right) && typeof left.higherIsBetter === 'boolean' && left.higherIsBetter === right.higherIsBetter && left.number !== right.number) {
      winner = (left.number > right.number) === left.higherIsBetter ? "a" : "b";
    }
    return { ...spec, key, a: specHasValue(left?.display) ? left!.display : "—", b: specHasValue(right?.display) ? right!.display : "—", winner };
  });
}

// Only reorganize generic imported groups; keep explicitly authored groups intact.
export function comparisonSection(spec: Pick<Spec, "group" | "slug">): string {
  if (!/^especifica[çc][õo]es$/i.test(spec.group)) return spec.group;
  const slug = spec.slug;
  if (/camera|camara|fotograf|sensor.*(frontal|traseiro)|filmagem|video-grav/.test(slug)) return "Câmeras";
  if (/bateria|carreg|energia|voltagem|tensao|consumo|potencia-eletrica/.test(slug)) return "Bateria e energia";
  if (/tela|ecra|resolucao|pixel|exibicao|brilho|atualizacao/.test(slug)) return "Tela e imagem";
  if (/processador|cpu|memoria|armazenamento|ram|gpu|chipset|disco/.test(slug)) return "Desempenho e armazenamento";
  if (/conect|wi-fi|wifi|bluetooth|sim|rede|celular|usb|porta|nfc|conector/.test(slug)) return "Conectividade";
  if (/sistema-operacional|software|aplicativo/.test(slug)) return "Software";
  if (/dimens|peso|cor$|material|altura|largura|profundidade|fator-de-forma/.test(slug)) return "Design e dimensões";
  if (/capacidade|funcao|programa|velocidade|temperatura|pressao|aquec|refrig|filtro/.test(slug)) return "Recursos e funções";
  return "Outras especificações";
}

// Public URLs stay stable when product names change; internal IDs are preserved.
export function publicProductSlug(id: string): string {
  if (id.length <= 84) return id;
  let a = 2166136261, b = 3339675911;
  for (let i = 0; i < id.length; i++) {
    a = Math.imul(a ^ id.charCodeAt(i), 16777619);
    b = Math.imul(b ^ id.charCodeAt(i), 2246822519);
  }
  const hash = (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0').slice(0, 4);
  const readable = id.replace(/-awin-.*$/, '').replace(/-b[a-z0-9]{9}$/, '');
  const prefix = readable.slice(0, 69).replace(/-[^-]*$/, '').replace(/-+$/, '');
  return `${prefix}-p-${hash}`;
}

/** Readable product name for headings: the part before the first comma or dash, capped near 60 characters. */
export function shortProductName(name: string, max = 60): string {
  const clean = name.replace(/\s+/g, " ").trim();
  const head = clean.split(/(?<!\d),|,(?!\d)|\s[-–|]\s/)[0].trim();
  const base = head.length >= 12 ? head : clean;
  if (base.length <= max) return base;
  const cut = base.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(" ") > 30 ? cut.lastIndexOf(" ") : max).replace(/[\s,.;:-]+$/, "") + "…";
}
