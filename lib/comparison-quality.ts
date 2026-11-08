import { comparisonRows, specHasValue, type Product } from './product-model';
import { compareProductIdentity, productIdentity } from './product-identity';
const identifier = /\b(?:ean|gtin|upc|mpn|asin|sku|codigo|modelo|fabricante|marca)\b/;
function substantive(slug: string, name: string) {
  return !identifier.test(`${slug} ${name}`.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
}
export function comparisonFacts(a: Product, b: Product) {
  const rows = comparisonRows(a,b).filter(row=>substantive(row.slug,row.name));
  const shared = rows.filter(row=>specHasValue(row.a)&&specHasValue(row.b));
  const differences = shared.filter(row=>row.a.normalize('NFKC').trim().toLowerCase()!==row.b.normalize('NFKC').trim().toLowerCase());
  return {shared,differences,missing:rows.filter(row=>!specHasValue(row.a)||!specHasValue(row.b))};
}
export function comparableProductKind(product: Product) {
  const name=product.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  return name.match(/^(air cooler|water ?cooler|processador|placa de video|placa[ -]mae|memoria|fonte|gabinete|ssd|hd|teclado|mouse|controle|console|impressora|scanner|soundbar|caixa de som|microfone|projetor|roteador|switch|repetidor|modem)\b/)?.[1] ?? product.category;
}
export function comparisonIndexable(a: Product, b: Product) {
  if(a.identityReviewRequired || b.identityReviewRequired)return false;
  if(a.id===b.id || a.category!==b.category || comparableProductKind(a)!==comparableProductKind(b))return false;
  const identity=(p:Product)=>productIdentity({name:p.name,brand:p.brand,category:p.category,specs:p.specs});
  if(compareProductIdentity(identity(a),identity(b)).relation==='same')return false;
  const facts=comparisonFacts(a,b);
  return facts.shared.length>=2 && facts.differences.length>=1;
}
