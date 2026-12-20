// Says why a listing cannot be an offer of a product. Only explicit contradictions count
// (another brand, voltage, size...): missing data never blocks, and colour is accepted.
export type OfferSubject = { name: string; brand?: string | null };
const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const words = (value: string) => plain(value).replace(/[^a-z0-9]+/g, " ").trim();
// Names that stores use for the same manufacturer.
const SAME_BRAND: Record<string, string> = { "springer midea": "midea", springer: "midea", "midea carrier": "midea", carrier: "midea", mastercook: "midea", redmi: "xiaomi", poco: "xiaomi", "3 coracoes": "tres", "tres coracoes": "tres", anker: "soundcore", "tp link": "tplink", walita: "philips", "philips walita": "philips", "newell brands": "oster", iphone: "apple", ipad: "apple", macbook: "apple", "xt racer": "xtracer", "xt office": "xtracer" };
// Brand names that are also ordinary words, components or platforms in a title.
const NOT_A_BRAND = new Set("generico generic sem marca nao informado outros importado nacional intel amd nvidia windows microsoft linux google android xbox playstation alexa max pro prime ultra plus mini dual one smart black white gamer storm master cooler tv led audio digital universal premium".split(" ").concat("sem marca", "nao informado"));
const brandOf = (value?: string | null) => { const name = words(value ?? "").replace(/^grupo /, ""); return !name || NOT_A_BRAND.has(name) ? "" : SAME_BRAND[name] ?? name; };
const brandNames = (title: string, known: Iterable<string>) => {
  const text = ` ${words(title)} `;
  return new Set([...known, ...Object.keys(SAME_BRAND)].flatMap(value => { const name = words(value), brand = brandOf(value); return brand && name.length > 2 && text.includes(` ${name} `) ? [brand] : []; }));
};
const number = (value: string) => String(Number(value.replace(",", ".")));
const all = (text: string, pattern: RegExp, read: (match: RegExpMatchArray) => string) => new Set([...text.matchAll(pattern)].map(read));
const MEASURES: [string, (title: string) => Set<string>][] = [
  ["voltagem", title => /\bbivolt\b|\b1[12]\d\s*v?\s*\/\s*2[23]0/.test(title) ? new Set() : all(title, /\b(110|115|120|127|220|230|240)\s*-?\s*(?:v\b|volts?\b)/g, match => Number(match[1]) < 200 ? "127 V" : "220 V")],
  ["BTUs", title => { const full = all(title, /\b(\d{1,2}[.,]?\d{3})\s*btus?\b/g, match => match[1].replace(/\D/g, "")); return full.size || !/\bar[ -]condicionado\b/.test(title) ? full : all(title, /\b(\d{1,2})k\b/g, match => `${match[1]}000`); }],
  // The largest figure is the storage; below 64 GB it may be memory, and "até 1 TB" is only an expansion limit.
  ["armazenamento", title => {
    const sizes = [...title.matchAll(/(ate\s+|expansivel[a-z\s]*)?\b(\d+(?:[.,]\d+)?)\s*(gb|tb)\b/g)].filter(match => !match[1]).map(match => Number(match[2].replace(",", ".")) * (match[3] === "tb" ? 1000 : 1)).map(value => value >= 1024 && value % 1024 === 0 ? value / 1024 * 1000 : value);
    const storage = Math.max(0, ...sizes);
    return new Set(storage >= 64 ? [storage >= 1000 ? `${storage / 1000} TB` : `${storage} GB`] : []);
  }],
  ["tamanho da tela", title => all(title, /\b(\d{2}(?:[.,]\d+)?)\s*(?:["”″]|''|pol\b|polegadas?\b)/g, match => number(match[1]))],
  ["tipo", title => /\bar[ -]condicionado\b/.test(title) ? new Set(/\bportatil\b/.test(title) ? ["portátil"] : /\bjanela\b/.test(title) ? ["de janela"] : /\bcassete\b/.test(title) ? ["cassete"] : /\b(?:split|hi[ -]?wall|hw)\b/.test(title) ? ["split"] : []) : new Set()],
  ["ciclo", title => /\bar[ -]condicionado\b/.test(title) ? new Set(/\bquente\b|\bq\/?f\b/.test(title) ? ["quente e frio"] : /\bfrio\b/.test(title) ? ["só frio"] : []) : new Set()],
  ["bocas", title => all(title, /\b([1-9])\s*(?:bocas|queimadores|q(?= ))/g, match => match[1])],
];

/** Returns the reason in words, or null when nothing contradicts the product. */
export function offerMismatch(product: OfferSubject, listing: OfferSubject, knownBrands: Iterable<string> = []): string | null {
  const known = [...knownBrands];
  const own = brandNames(product.name, known), other = brandNames(listing.name, known);
  for (const [set, value] of [[own, product.brand], [other, listing.brand]] as const) { const brand = brandOf(value); if (brand) set.add(brand); }
  const related = [...own].some(left => [...other].some(right => left === right || ` ${left} `.includes(` ${right} `) || ` ${right} `.includes(` ${left} `) || left.replace(/ /g, "") === right.replace(/ /g, "")));
  if (own.size && other.size && !related) return `marca: o produto é ${[...own].join("/")} e o anúncio é ${[...other].join("/")}`;
  const left = plain(product.name), right = plain(listing.name);
  // A part made for the product is not the product.
  const part = /^(?:kit )?(?:filtro|refil|capa|capinha|pelicula|suporte|copo|jarra|lamina|peca|borracha|bateria|carregador|controle remoto|bolsa|case)\b.*\b(?:para|pra|compativel)\b/;
  if (part.test(right) && !part.test(left)) return "acessório: o anúncio é de uma peça ou acessório";
  for (const [label, read] of MEASURES) {
    const a = read(left), b = read(right);
    if (a.size && b.size && ![...a].some(value => b.has(value))) return `${label}: o produto é ${[...a].join("/")} e o anúncio é ${[...b].join("/")}`;
  }
  return null;
}
