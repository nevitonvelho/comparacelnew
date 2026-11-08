import { createHmac, timingSafeEqual } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { extensionProductSimilarity } from "./extension-products";
import { adminProductFromData } from "./admin-store";
import type { AwinFeedProduct } from "./awin-feed-model";
import { AdminError, slugify } from "./admin-model";
import { validGtin } from "./product-identity";
import { checkAwinIdentities, type AwinIdentityCheck } from "./awin-identity";

export type AwinProductMatch = { id: string; name: string; score: number; reason: string; exact: boolean; revision?: number; reviewRequired?: boolean };
const cleanCode = (value: string) => value.normalize("NFKC").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
const cleanBrand = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
function gtin(value: string) {
  const normalized = value.normalize("NFKC").trim().replace(/[\s.-]/g, "");
  return validGtin(normalized) ? normalized.padStart(14, "0") : "";
}
function identifiers(specs: { slug: string; name: string; value: string }[]) {
  const eans: string[] = [], mpns: string[] = [], models: string[] = [];
  for (const spec of specs) {
    const label = `${spec.slug} ${spec.name}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (/\b(ean|gtin|upc|codigo.de.barras|barcode)\b/.test(label)) eans.push(gtin(spec.value));
    if (/\b(mpn|codigo.do.fabricante|part.number)\b/.test(label)) mpns.push(cleanCode(spec.value));
    if (/\b(modelo|model)\b/.test(label)) models.push(cleanCode(spec.value));
  }
  return { eans: [...new Set(eans.filter(Boolean))], mpns: [...new Set(mpns.filter(Boolean))], models: [...new Set(models.filter(Boolean))] };
}

export async function suggestAwinProductMatches(db: Firestore, rows: AwinFeedProduct[], includeSimilar = true) {
  const [snapshot, brandSnapshot] = await Promise.all([
    db.collection("products").select("name", "brandId", "brandName", "categorySlug", "specs").get(),
    db.collection("brands").select("name").get(),
  ]);
  const brands = new Map(brandSnapshot.docs.map(doc => [doc.id, String(doc.data().name ?? "")]));
  const products = snapshot.docs.map(doc => {
    const raw = doc.data(), product = adminProductFromData(doc.id, raw);
    return { product, brand: brands.get(product.brandId) ?? String(raw.brandName ?? ""), ...identifiers(product.specs) };
  });
  type Candidates = typeof products;
  const byEan = new Map<string, Candidates>(), byCodeBrand = new Map<string, Candidates>(), byNameBrand = new Map<string, Candidates>();
  for (const candidate of products) {
    for (const ean of candidate.eans) byEan.set(ean, [...(byEan.get(ean) ?? []), candidate]);
    if (candidate.brand) for (const code of new Set([...candidate.mpns, ...candidate.models])) {
      const key = `${cleanBrand(candidate.brand)}:${code}`;
      byCodeBrand.set(key, [...(byCodeBrand.get(key) ?? []), candidate]);
    }
    if (candidate.brand) {
      const key = `${cleanBrand(candidate.brand)}:${slugify(candidate.product.name)}`;
      byNameBrand.set(key, [...(byNameBrand.get(key) ?? []), candidate]);
    }
  }
  const checks: AwinIdentityCheck[] = [];
  const result = new Map<string, AwinProductMatch[]>();
  for (const row of rows) {
    const rowBrand = cleanBrand(row.brand);
    const retrieved = new Map<string, Candidates[number]>();
    for (const candidate of byEan.get(gtin(row.ean)) ?? []) retrieved.set(candidate.product.id, candidate);
    if (rowBrand) for (const code of [row.mpn, row.model ?? ""].map(cleanCode).filter(Boolean)) {
      for (const candidate of byCodeBrand.get(`${rowBrand}:${code}`) ?? []) retrieved.set(candidate.product.id, candidate);
    }
    // Same-name matches are candidates, never proof. Laravel owns the decision.
    if (!retrieved.size && rowBrand) for (const candidate of byNameBrand.get(`${rowBrand}:${slugify(row.name)}`) ?? []) {
      retrieved.set(candidate.product.id, candidate);
    }
    if (retrieved.size) {
      const candidates = [...retrieved.values()].slice(0, 3);
      result.set(row.id, candidates.map(({ product }) => ({ id: product.id, name: product.name, score: 0.99, reason: "Identificação candidata; confira a variante", exact: false, reviewRequired: true })));
      // A truncated candidate set must never look like a unique exact match.
      if (retrieved.size <= 3) for (const { product } of candidates) checks.push({ key: String(checks.length), productId: product.id, row });
    } else if (includeSimilar) {
      result.set(row.id, products.map(({ product }) => ({ product, score: extensionProductSimilarity(`${row.brand} ${row.name}`, product.name) }))
        .filter(candidate => candidate.score >= 0.55).sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name, "pt-BR")).slice(0, 3)
        .map(({ product, score }) => ({ id: product.id, name: product.name, score, reason: "Nome e modelo semelhantes; confira a variante", exact: false })));
    } else result.set(row.id, []);
  }
  for (const [index, decision] of (await checkAwinIdentities(checks)).entries()) {
    const check = checks[index];
    const candidate = result.get(check.row.id)!.find(match => match.id === check.productId)!;
    candidate.exact = decision.exact;
    candidate.revision = decision.revision;
    candidate.reason = decision.exact ? "Identidade e variante confirmadas pelo catálogo" : `Revisão necessária: ${[...decision.conflicts, ...decision.unknown, ...decision.reasons].join(" · ")}`;
  }
  return result;
}

export function exactAwinDuplicateMessage(matches: AwinProductMatch[] | undefined) {
  const exact = matches?.filter(match => match.exact) ?? [];
  return exact.length ? `Já existe uma ficha com o mesmo identificador: ${exact.map(match => match.name).join(", ")}. Vincule a oferta a essa ficha para evitar duplicação.` : null;
}
export function awinDraftDuplicateMessage(matches: AwinProductMatch[] | undefined) {
  const likely = matches?.filter(match => match.exact || match.reviewRequired) ?? [];
  return likely.length ? `Há fichas candidatas com nome ou identificador relacionado: ${likely.map(match => match.name).join(", ")}. Revise a identidade antes de criar outra ficha; variantes divergentes não devem ser vinculadas.` : null;
}

export async function findAwinCatalogDuplicateGroups(db: Firestore) {
  const [snapshot, brandSnapshot] = await Promise.all([
    db.collection("products").select("name", "brandId", "specs").get(),
    db.collection("brands").select("name").get(),
  ]);
  const brands = new Map(brandSnapshot.docs.map(doc => [doc.id, String(doc.data().name ?? "")]));
  const groups = new Map<string, { reason: string; identifier: string; products: { id: string; name: string }[] }>();
  for (const doc of snapshot.docs) {
    const raw = doc.data(), product = adminProductFromData(doc.id, raw), ids = identifiers(product.specs);
    const brand = cleanBrand(brands.get(product.brandId) ?? String(raw.brandName ?? ""));
    const keys: [string, string][] = [];
    for (const ean of ids.eans) keys.push([`EAN candidato ${ean}`, `ean:${ean}`]);
    if (brand) for (const mpn of ids.mpns) keys.push([`Marca + MPN candidato ${mpn}`, `mpn:${brand}:${mpn}`]);
    if (brand) keys.push(["Marca + nome iguais", `name:${brand}:${slugify(product.name)}`]);
    for (const [reason, key] of keys) {
      const group = groups.get(key) ?? { reason, identifier: key.slice(key.indexOf(":") + 1), products: [] };
      group.products.push({ id: product.id, name: product.name }); groups.set(key, group);
    }
  }
  return { productsScanned: snapshot.size, groups: [...groups.values()].filter(group => group.products.length > 1).sort((a, b) => b.products.length - a.products.length || a.reason.localeCompare(b.reason)).slice(0, 500) };
}

type ExactMatchClaim = { uid: string; feedId: string; advertiserId: number; feedVersion: string; feedProductId: string; productId: string; revision: number; price: number; exp: number };
function matchSignature(payload: string) {
  const key = process.env.AWIN_API_TOKEN;
  if (!key) throw new Error("Awin matcher is not configured");
  return createHmac("sha256", key).update(payload).digest("base64url");
}
export function signAwinExactMatch(claim: Omit<ExactMatchClaim, "exp">) {
  const payload = Buffer.from(JSON.stringify({ ...claim, exp: Date.now() + 15 * 60 * 1000 } satisfies ExactMatchClaim)).toString("base64url");
  return `${payload}.${matchSignature(payload)}`;
}
export function verifyAwinExactMatch(value: unknown, uid: string): ExactMatchClaim {
  if (typeof value !== "string" || value.length > 2000) throw new AdminError("Correspondência inválida. Analise o catálogo novamente.", 409);
  const [payload, signature, ...extra] = value.split(".");
  if (!payload || !signature || extra.length) throw new AdminError("Correspondência inválida. Analise o catálogo novamente.", 409);
  const expected = Buffer.from(matchSignature(payload)), received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) throw new AdminError("Correspondência inválida. Analise o catálogo novamente.", 409);
  const claim = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as ExactMatchClaim;
  if (claim.uid !== uid || claim.exp < Date.now() || !/^\d+$/.test(claim.feedId) || !Number.isSafeInteger(claim.advertiserId) || !/^[A-Za-z0-9_-]{1,100}$/.test(claim.feedProductId) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(claim.productId) || !Number.isSafeInteger(claim.revision) || !(claim.price > 0) || !Number.isFinite(claim.price)) throw new AdminError("Correspondência expirada ou inválida. Analise o catálogo novamente.", 409);
  return claim;
}
