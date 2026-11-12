import { searchCatalogIndex } from "./catalog-search";
import { curateCatalogProduct, listingMarkers } from "./catalog-curation";
import { offerPriceFreshness, offerProductPage } from "./admin-price-freshness";
import type { Firestore } from "firebase-admin/firestore";
import { AdminError, type AdminProduct, slugify } from "./admin-model";
import { parseImportLine, type ImportSource } from "./admin-import-model";
import { adminProductFromData } from "./admin-store";

export function extensionProductIdentity(pageUrl: string, source: ImportSource) {
  const entry = parseImportLine(pageUrl, source);
  if (!entry.externalId) throw new AdminError("Abra a página do produto para identificar o anúncio.");
  return entry.kind === "item" ? `item-${entry.externalId}` : entry.externalId;
}
export function offerMatchesIdentity(offer: AdminProduct["offers"][number], source: ImportSource, externalId: string) {
  if (offer.externalId === externalId) return true;
  try { return extensionProductIdentity(offer.url, source) === externalId; } catch { return false; }
}
export function offerBelongsToSource(offer: AdminProduct["offers"][number], source: ImportSource) {
  try {
    const host=new URL(offer.url).hostname.toLowerCase();
    return source === "magalu" ? ["magazinevoce.com.br","www.magazinevoce.com.br","magazineluiza.com.br","www.magazineluiza.com.br"].includes(host) : source === "shopee" ? ["shopee.com.br","www.shopee.com.br","s.shopee.com.br","shope.ee","shp.ee"].includes(host) : source === "amazon" ? host === "amzn.to" || host === "amazon.com.br" || host.endsWith(".amazon.com.br") : host === "meli.la" || host === "mercadolivre.com.br" || host.endsWith(".mercadolivre.com.br") || host === "mercadolivre.com" || host.endsWith(".mercadolivre.com");
  } catch { return false; }
}
async function lookupExtensionMatch(db: Firestore, source: ImportSource, externalId: string) {
  const mapping = await db.doc(`adminImportSources/${source}-${externalId}`).get();
  if (mapping.exists) {
    const doc = await db.doc(`products/${mapping.data()!.productId}`).get();
    if (doc.exists) return {product:adminProductFromData(doc.id, doc.data()!),candidates:[]};
  }
  const holds=(product: AdminProduct)=>product.offers.some(offer => offerMatchesIdentity(offer, source, externalId));
  for (let attempt = 0; ; attempt++) {
    const candidates = await readExtensionCandidates(db);
    const matches = candidates.filter(holds);
    if (matches.length > 1) throw new AdminError("Este anúncio aparece em mais de uma ficha. Corrija as ofertas no painel.", 409);
    if (!matches.length) return {product:null,candidates};
    const doc = await db.doc(`products/${matches[0].id}`).get();
    const product = doc.exists && !doc.data()!.mergedInto ? adminProductFromData(doc.id,doc.data()!) : null;
    // The cached catalog may predate a removal, merge or edit: trust only the current document.
    if (product && holds(product)) return {product,candidates};
    clearExtensionCandidates(db);
    if (attempt >= 1) return {product:null,candidates:await readExtensionCandidates(db)};
  }
}
export async function lookupExtensionProduct(db: Firestore, source: ImportSource, externalId: string) {
  return (await lookupExtensionMatch(db,source,externalId)).product;
}
// Every lookup without a linked mapping reads the whole catalog. The listing
// badges and the panel query at the same time, so concurrent and repeated
// lookups share one read for a short while; writes clear it.
const candidateCache=new WeakMap<Firestore,{at:number;products:Promise<AdminProduct[]>}>();
const CANDIDATE_TTL=120_000;
export function clearExtensionCandidates(db: Firestore) { candidateCache.delete(db); }
function readExtensionCandidates(db: Firestore) {
  const cached=candidateCache.get(db);
  if(cached && Date.now()-cached.at<CANDIDATE_TTL)return cached.products;
  const started=Date.now();
  const products=db.collection("products").select("name","categorySlug","offers","mergedInto","imageUrl","isActive","brandId","brand").get().then(snapshot=>{
    const elapsed=Date.now()-started;
    if(elapsed>2000)console.warn(`[extension] catalog read took ${elapsed} ms for ${snapshot.docs.length} products`);
    return snapshot.docs.filter(doc=>!doc.data().mergedInto).map(doc=>adminProductFromData(doc.id,doc.data()));
  });
  candidateCache.set(db,{at:started,products});
  // A failed read must not be served to the next lookup.
  products.catch(()=>{if(candidateCache.get(db)?.products===products)candidateCache.delete(db);});
  return products;
}
export async function lookupExtensionProductWithSuggestions(db: Firestore, source: ImportSource, externalId: string, pageName: string) {
  const {product,candidates}=await lookupExtensionMatch(db,source,externalId);
  if (product || !pageName) return {product,suggestions:[]};
  const indexed=await indexedExtensionProducts(db,pageName);
  const brands=catalogBrands(candidates.length?candidates:indexed ?? []);
  const ranked=indexed?.length?suggestCandidates(indexed,pageName,brands):[];
  return {product,suggestions:ranked.length?ranked:suggestCandidates(candidates,pageName)};
}
export async function searchExtensionProducts(db: Firestore, query: string) {
  const normalized = slugify(query).replaceAll("-", " ");
  if (normalized.length < 2) return [];
  const words = normalized.split(" ");
  const indexed = await indexedExtensionProducts(db, query);
  // Manual search stays permissive, but compatible products come first.
  if (indexed?.length) return indexed.map((product,index)=>({product,index,score:extensionProductSimilarity(query,product.name)})).sort((a,b)=>b.score-a.score || a.index-b.index).map(match=>extensionProductSummary(match.product));
  const products = await readExtensionCandidates(db);
  return products.map(product => {
    const text = slugify(`${product.name} ${product.id}`).replaceAll("-", " ");
    const exact=slugify(query)===slugify(product.name) || slugify(query)===product.id;
    const allWords=words.every(word=>text.includes(word));
    const similarity=extensionProductSimilarity(query,product.name);
    return {product,score:exact?3:allWords?2:similarity};
  }).filter(match=>match.score>0).sort((a,b)=>b.score-a.score || a.product.name.localeCompare(b.product.name))
    .slice(0,30).map(match=>extensionProductSummary(match.product));
}
// The admin lives on the management domain; the public site redirects /admin to its home.
export function extensionEditUrl(id: string) {
  // The frontend environment stores ".../painel" and the Go backend only the origin.
  let origin="https://gerencia.comparacel.com.br";
  try{origin=new URL(process.env.ADMIN_MANAGEMENT_URL || origin).origin;}catch{/* Keep the production domain. */}
  return `${origin}/painel/produtos/${encodeURIComponent(id)}`;
}
// A few short characteristics distinguish catalog entries with similar names.
function summarySpecs(specs: AdminProduct["specs"]) {
  return [...(specs ?? [])].filter(spec=>spec.value && spec.value.length<=40).sort((a,b)=>a.order-b.order).slice(0,6)
    .map(spec=>({name:spec.name,value:spec.type==="bool"?(spec.value==="true"?"Sim":"Não"):`${spec.value}${spec.unit?` ${spec.unit}`:""}`}));
}
export function extensionProductSummary(product: AdminProduct) {
  return {id: product.id, name: product.name, category: product.category, imageUrl: product.imageUrl || null, isActive: product.isActive, specs: summarySpecs(product.specs), offers: product.offers.map(offer => ({id: offer.id, storeId: offer.storeId, externalId: offer.externalId, url: offer.url, price: offer.price,available:offer.available})), editPath: extensionEditUrl(product.id)};
}

export async function lookupExtensionListing(db: Firestore, source: ImportSource, entries: {pageUrl: string; name: string}[]) {
  const identities = entries.map(entry => {
    // Sponsored search cards may expose only a tracking URL. Match by title
    // in that case, without claiming that the advertisement is already linked.
    const host = new URL(entry.pageUrl).hostname;
    const allowed = source === "magalu" ? /^(?:www\.)?(?:magazinevoce|magazineluiza)\.com\.br$/ : source === "shopee" ? /^(?:www\.)?shopee\.com\.br$/ : source === "amazon" ? /(^|\.)amazon\.com\.br$/ : /(^|\.)mercadolivre\.com\.br$/;
    if (!allowed.test(host)) throw new AdminError("Página inválida.");
    try { return extensionProductIdentity(entry.pageUrl, source); } catch { return null; }
  });
  const products = await readExtensionCandidates(db);
  return entries.map((entry, index) => {
    const identity = identities[index];
    const exact = identity ? products.filter(product => product.offers.some(offer => offerBelongsToSource(offer, source) && offerMatchesIdentity(offer, source, identity))) : [];
    const suggestions = exact.length ? [] : products.map(product => ({product, score: extensionProductSimilarity(entry.name, product.name, {product: product.brandId, brands: catalogBrands(products)})}))
      .filter(match => match.score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map(match => extensionProductSummary(match.product));
    return {pageUrl: entry.pageUrl, conflict: exact.length > 1, product: exact.length === 1 ? extensionProductSummary(exact[0]) : null, suggestions};
  });
}

function productNameTokens(value: string) {
  const normalized=slugify(value.replace(/(\w)\+(?=\s|$)/g,"$1 plus").replace(/(\d{1,3})\.(\d{3})(?=\s*btus?)/gi,"$1$2").replace(/btus/gi,"btu").replace(/(\d+)\s*["″”]/g, "$1pol").replace(/micro[ -]?ondas/gi,"microondas")).replaceAll("-", " ")
    .replace(/\b(\d+)\s+(gb|tb|mb|kg|l|litros|v|volts|w|watts|btu|pol|polegadas|mm|cm|hz|rpm|mah)\b/g, "$1$2");
  const ignored=new Set(["de","da","do","das","dos","com","para","e","a","o","um","uma","produto","novo","nova","amazon","mercado","livre"]);
  return [...new Set(normalized.split(" ").filter(word=>word.length>1 && !ignored.has(word)).map(word=>word.replace(/^un(\d{2})([a-z]\d{4}[a-z])[a-z0-9]*$/, "$1pol $2").replace(/litros$/, "l").replace(/volts$/, "v").replace(/watts$/, "w").replace(/polegadas$/, "pol")).flatMap(word=>word.split(" ")).map(word=>{
    // 1TB, 1000GB and 1024GB name the same capacity.
    const tb=word.match(/^(\d+)tb$/);if(tb)return `${Number(tb[1])*1000}gb`;
    const gb=word.match(/^(1024|2048|4096|8192)gb$/);return gb?`${Number(gb[1])/1024*1000}gb`:word;
  }))];
}
// Brand phrases of the catalog ("rise mode", "mach1"). Generic names are not brands.
const brandCache=new WeakMap<AdminProduct[],Set<string>>();
export function catalogBrands(products: AdminProduct[]) {
  let brands=brandCache.get(products);
  if(!brands){
    brands=new Set(products.map(product=>slugify(product.brandId || "").replaceAll("-"," ")).filter(brand=>brand.length>=3 && !/^(?:generico|generic|sem marca|marca|outros?|importado|nacional)$/.test(brand)));
    brandCache.set(products,brands);
  }
  return brands;
}
// A title naming another catalog brand near its start ("Air Cooler Mach1 ...")
// is not this product, however many generic words it shares. Compatibility
// mentions ("para AMD e Intel") come later in the title and are ignored.
function brandConflict(pageName: string, productName: string, productBrand: string, brands: Set<string>) {
  const own=slugify(productBrand).replaceAll("-"," ");
  if(!own || !brands.size)return false;
  const lead=` ${slugify(pageName).replaceAll("-"," ").split(" ").slice(0,6).join(" ")} `;
  const product=` ${slugify(productName).replaceAll("-"," ")} `;
  if(lead.includes(` ${own} `))return false;
  for(const brand of brands)if(brand!==own && lead.includes(` ${brand} `) && !product.includes(` ${brand} `))return true;
  return false;
}
export function extensionProductSimilarity(pageName: string, productName: string, brand?: {product?: string; brands?: Set<string>}) {
  if(brand?.product && brand.brands && brandConflict(pageName,productName,brand.product,brand.brands))return 0;
  const iphoneVariant=(value:string)=>{
    const match=value.toLowerCase().match(/\biphone\s*(\d{1,2})(e)?(?:\s+(pro\s+max|pro|plus|mini))?\b/);
    return match ? `${match[1]}${match[2] ?? ""}:${match[3]?.replace(/\s+/g," ") ?? "standard"}` : null;
  };
  const pageVariant=iphoneVariant(pageName),productVariant=iphoneVariant(productName);
  if(pageVariant && productVariant && pageVariant!==productVariant)return 0;
  // A capa/película or a used unit naming the model is not the catalog product.
  const pageMarkers=listingMarkers(pageName),productMarkers=listingMarkers(productName);
  if(pageMarkers.accessory!==productMarkers.accessory || pageMarkers.notNew && !productMarkers.notNew)return 0;
  const page=productNameTokens(pageName);const product=productNameTokens(productName);
  if(page.length<2 || product.length<2)return 0;
  const shared=page.filter(word=>product.includes(word));
  // Compare each attribute separately; missing voltage is not a conflict.
  // Measures are attributes, never model codes: every "Air Cooler 120mm" shares 120mm.
  const units=/^\d+(?:gb|tb|mb|kg|l|v|w|btu|pol|mm|cm|hz|rpm|mah)$/;
  const models=(words:string[])=>words.filter(word=>/[a-z]/.test(word) && /\d/.test(word) && !units.test(word) && !/^(?:4k|8k|5g|4g|3g)$/.test(word));
  const pageModels=models(page);const productModels=models(product);
  if(pageModels.length && productModels.length && !pageModels.some(model=>productModels.includes(model)))return 0;
  // Titles may omit attributes, but every value in the shorter list must exist
  // in the other: 8GB/256GB is not 16GB/256GB.
  const conflicts=(left:string[],right:string[])=>{
    if(!left.length || !right.length)return false;
    const [few,many]=left.length<=right.length?[left,right]:[right,left];
    return few.some(value=>!many.includes(value));
  };
  for(const unit of ["gb","tb","mb","kg","l","v","w","btu","pol","mm","cm","hz","rpm","mah"]) {
    const attribute=new RegExp(`^\\d+${unit}$`);
    if(conflicts(page.filter(word=>attribute.test(word)),product.filter(word=>attribute.test(word))))return 0;
  }
  const pick=(words:string[],pattern:RegExp)=>words.filter(word=>pattern.test(word));
  if(conflicts(pick(page,/^(?:windows|linux|chromeos|ubuntu|macos)$/),pick(product,/^(?:windows|linux|chromeos|ubuntu|macos)$/)))return 0;
  if(conflicts(pick(page,/^(?:i[3579]|celeron|pentium|ryzen|m[1-5])$/),pick(product,/^(?:i[3579]|celeron|pentium|ryzen|m[1-5])$/)))return 0;
  const colors=(words:string[])=>words.map(word=>word==="garfite"?"grafite":word).filter(word=>["preto","branco","verde","azul","rosa","grafite","chumbo","vermelho","roxo","laranja","prata","dourado"].includes(word));
  const pageColors=colors(page),productColors=colors(product);
  if(pageColors.length && productColors.length && !pageColors.some(color=>productColors.includes(color)))return 0;
  const sharedModel=pageModels.some(model=>productModels.includes(model));
  // Same base model with a different edition: S24 vs S24 Ultra, Redmi Note 13 vs 13 Pro.
  const editions=(words:string[])=>words.filter(word=>["pro","max","plus","ultra","lite","mini","fe","neo","prime"].includes(word)).sort().join(" ");
  if(sharedModel && editions(page)!==editions(product))return 0;
  if(sharedModel && shared.length>=3)return 0.9+0.1*shared.length/Math.max(page.length,product.length);
  if(shared.length<Math.min(3,page.length,product.length))return 0;
  const coverage=shared.length/Math.min(page.length,product.length);
  const overlap=2*shared.length/(page.length+product.length);
  return coverage>=0.65 && overlap>=0.5?overlap:0;
}
async function indexedExtensionProducts(db: Firestore, text: string) {
  const hits = await searchCatalogIndex({text,activeOnly:false,limit:30});
  if (!hits?.length) return null;
  const docs = await db.getAll(...hits.map(hit=>db.doc(`products/${hit.id}`)));
  return docs.filter(doc=>doc.exists && !doc.data()!.mergedInto && curateCatalogProduct(String(doc.data()!.name || ""),String(doc.data()!.categorySlug || "")).eligible).map(doc=>adminProductFromData(doc.id,doc.data()!));
}
export async function suggestExtensionProducts(db: Firestore, pageName: string) {
  // Search relevance alone suggests other models; keep only compatible ones.
  const indexed=await indexedExtensionProducts(db,pageName);
  const ranked=indexed?.length?suggestCandidates(indexed,pageName):[];
  return ranked.length?ranked:suggestCandidates(await readExtensionCandidates(db),pageName);
}
function suggestCandidates(products: AdminProduct[], pageName: string, brands=catalogBrands(products)) {
  return products
    .map(product=>({product,score:extensionProductSimilarity(pageName,product.name,{product:product.brandId,brands})}))
    .filter(match=>match.score>0).sort((a,b)=>b.score-a.score || a.product.name.localeCompare(b.product.name))
    .slice(0,5).map(match=>extensionProductSummary(match.product));
}

// Category for a new product, from the title type and the compatible catalog
// entries. Disagreement yields no category: a wrong one publishes the product
// in the wrong showcase, so the user decides.
export function detectExtensionCategory(name: string, related: {category: string}[]) {
  const curated=curateCatalogProduct(name,"",true);
  const byTitle=curated.eligible && curated.category ? curated.category : null;
  const relatedCategories=[...new Set(related.map(product=>product.category).filter(Boolean))];
  const byRelated=relatedCategories.length===1 ? relatedCategories[0] : null;
  if(byTitle && byRelated && byTitle!==byRelated)return {category:null,conflict:[byTitle,byRelated]};
  if(byTitle)return {category:byTitle,source:byRelated?"title-and-related":"title"};
  if(byRelated)return {category:byRelated,source:"related"};
  return {category:null};
}
// Only the title is checked when importing: it is the evidence the user sees.
export function titleCategory(name: string) {
  const curated=curateCatalogProduct(name,"",true);
  return curated.eligible && curated.category ? curated.category : null;
}

export function extensionPriceQueue(products: AdminProduct[], now = Date.now()) {
  return products.flatMap(product => product.offers.flatMap(offer => {
    const source = (["amazon", "mercadolivre", "shopee", "magalu"] as const).find(source => offerBelongsToSource(offer, source));
    if (!source) return [];
    const freshness = offerPriceFreshness(offer, 7, now);
    const pageUrl = offerProductPage(offer, source === "magalu" ? "Magazine Luiza" : source === "shopee" ? "Shopee" : source === "amazon" ? "Amazon" : "Mercado Livre");
    // Short affiliate URLs without a known identity require manual review.
    try {
      const identity = extensionProductIdentity(pageUrl, source);
      if (!offerMatchesIdentity(offer, source, identity)) return [];
      return [{productId: product.id, name: product.name, storeId: offer.storeId, source, identity, pageUrl, offerUrl: offer.url, checkedAt: freshness.checkedAt}];
    } catch { return []; }
  })).sort((a, b) => (a.checkedAt ?? 0) - (b.checkedAt ?? 0) || a.name.localeCompare(b.name));
}

export function validateExtensionBatchOffer(product: AdminProduct | null, source: "amazon" | "mercadolivre" | "shopee" | "magalu", identity: string, input: Record<string, unknown>, captureName = "") {
  if (!["price", "unavailable"].includes(String(input.mode)) || !product || typeof input.storeId !== "string" || typeof input.offerUrl !== "string") throw new AdminError("Lote inválido.");
  const offer = product.offers.find(offer => offer.storeId === input.storeId && offer.url === input.offerUrl);
  const identityMatches = offer && offerMatchesIdentity(offer, source, identity);
  // A catalog URL may redirect to its seller-specific item on the same catalog.
  let catalogRedirect = false;
  if(source === "mercadolivre" && offer && typeof input.expectedIdentity === "string" && /^MLB\d+$/.test(input.expectedIdentity) && /^item-MLB\d+$/.test(identity) && offerMatchesIdentity(offer,source,input.expectedIdentity) && typeof input.capture === "object" && input.capture) {
    try {
      const page=new URL(String((input.capture as Record<string,unknown>).pageUrl));
      catalogRedirect = ["mercadolivre.com.br","www.mercadolivre.com.br"].includes(page.hostname) && page.pathname.match(/\/p\/(MLB\d+)(?:\/|$)/)?.[1] === input.expectedIdentity && extensionProductSimilarity(captureName,product.name)>=0.65;
    } catch { /* A different or unidentifiable page requires review. */ }
  }
  const redirectedUnavailable = !identityMatches && input.mode === "unavailable" && typeof input.expectedIdentity === "string"
    && offer && offerMatchesIdentity(offer, source, input.expectedIdentity)
    && extensionProductSimilarity(captureName, product.name) >= 0.65;
  if (!offer || offer.url !== input.offerUrl || !offerBelongsToSource(offer, source) || (!identityMatches && !redirectedUnavailable && !catalogRedirect)) {
    throw new AdminError("O anúncio não corresponde à oferta cadastrada. Revise no painel.", 409);
  }
  return { offer, redirectedUnavailable: Boolean(redirectedUnavailable), catalogRedirect };
}
