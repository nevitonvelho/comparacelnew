import type { Product } from './product-model';

const productTerms: Record<string, string> = {
  geladeiras: 'geladeira', refrigeradores: 'refrigerador', notebooks: 'notebook',
  celulares: 'celular', smartphones: 'celular', smartphone: 'celular',
  televisoes: 'televisao', tv: 'televisao', tvs: 'televisao',
  fogoes: 'fogao', microondas: 'micro ondas', cafeteiras: 'cafeteira',
  lavadoras: 'lavadora', freezers: 'freezer', monitores: 'monitor',
};
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\b[a-z]+\b/g, word => productTerms[word] || word).replace(/frost[ -]?free/g, 'frost free');
export function blogProductQuery(topic: string, keyword = '') {
  const subject = normalize(topic);
  const base = normalize(keyword.trim() || topic)
    .replace(/\b\d+\s*(?:otimas?\s*)?(?:opcoes?|modelos?)\b/g, ' ')
    .replace(/\b(top\s*\d+|20\d{2}|melhor(?:es)?|otimas?|opcoes?|guia|compra|comprar|como|escolher|comparativo|comparar|para|com|dos?|das?|de|em|sua?|seu|casa)\b/g, ' ');
  // A broad keyword must not erase explicit requirements from the article topic.
  const requirements = subject.match(/\bfrost\s+free\b|\binverter\b|\b\d+(?:[.,]\d+)?\s*(?:polegadas?|pol\b|gb\b|tb\b|litros?|kg\b|btus?\b)/g) || [];
  return [...new Set([base, ...requirements].join(' ').replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/))].join(' ').slice(0, 300);
}
// Search relevance alone cannot enforce dimensions: a 55-inch TV is not a 32-inch candidate.
export function selectBlogProducts(products: Product[], query: string, limit = 8, requirements = query) {
  const normalized = normalize(requirements);
  const dimensions = [...normalized.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(polegadas?|pol\b|"|”|gb\b|tb\b|litros?|kg\b|btus?\b)/g)];
  const words = blogProductQuery(query).replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter(w => w.length > 2 && !/^\d+$/.test(w) && !/^(polegadas?|pol|litros?)$/.test(w));
  const seen = new Set<string>();
  return products.filter(product => {
    if (!product.offers.some(offer => offer.available && offer.url && typeof offer.price === "number" && Number.isFinite(offer.price) && offer.price > 0)) return false;
    const name = normalize(product.name), facts = normalize([product.name, ...product.specs.map(s => `${s.name} ${s.display}`)].join(' '));
    if (words.length && words.filter(word => facts.includes(word)).length < Math.ceil(words.length * 0.75)) return false;
    if (normalized.includes('televisao') && product.category !== 'televisoes') return false;
    for (const [, number, unit] of dimensions) {
      const value = number.replace(',', '.');
      if (/^(polegada|pol|"|”)/.test(unit)) {
        const screen = product.specs.filter(s => /^(tela|polegadas?)$|tamanho.*(tela|display)|diagonal/.test(normalize(s.name))).map(s => normalize(s.display)).join(' ');
        if (!new RegExp(`\\b${value.replace('.', '\\.')}\\b`).test(screen || name)) return false;
      } else if (!new RegExp(`\\b${value.replace('.', '\\.')}\\s*${unit.startsWith('litro') ? 'l(?:itros?)?' : unit.replace(/s$/, '')}`, 'i').test(facts)) return false;
    }
    const identity = name.replace(/[^a-z0-9]+/g, '');
    if (seen.has(identity)) return false;
    seen.add(identity);return true;
  }).slice(0, Math.min(8, Math.max(1, limit)));
}
