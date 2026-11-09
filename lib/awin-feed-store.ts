import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { AdminError, slugify, type AdminProduct, type AdminSpec } from "./admin-model";
import { adminProductFromData, saveAdminProduct } from "./admin-store";
import { ensureImportReference } from "./admin-import-store";
import { readAwinStoreId } from "./awin-store";
import { awinFeedFresh, type AwinFeed, type AwinFeedProduct } from "./awin-feed-model";
import type { AwinProgramme } from "./awin-model";
import { getAdminBucket } from "./firebase/admin";
import { getDownloadURL } from "./laravel-storage";
import { fetchImportResource } from "./admin-import-fetch";
import { inspectAdminImage } from "./admin-image";
import { awinDraftDuplicateMessage, suggestAwinProductMatches } from "./awin-match";
import { curateCatalogProduct } from "./catalog-curation";
import { extractAwinSpecifications } from "./awin-specs";
import { requireAwinIdentity } from "./awin-identity";

export function awinFeedIdentity(programme: AwinProgramme, row: AwinFeedProduct) {
  const hash = createHash("sha256").update(row.productUrl).digest("hex").slice(0, 24);
  return { key: `awin-${programme.id}-${hash}`, externalId: `AWIN${programme.id}-${hash}`, offerId: `awin-${programme.id}-${hash}` };
}
export async function importAwinFeedProduct(db: Firestore, actor: { uid: string; email?: string }, programme: AwinProgramme, feed: AwinFeed, row: AwinFeedProduct, input: Record<string, unknown>, options: { duplicateCheck?: boolean; brandId?: string; storeId?: string } = {}) {
  if (input.confirmed !== true) throw new AdminError("Confira o anúncio, a variante e a disponibilidade na loja antes de importar.");
  const identity = awinFeedIdentity(programme, row);
  const existingMapping = (await db.doc(`adminImportSources/${identity.key}`).get()).data();
  const creating = input.action === "draft";
  if (creating) {
    if (options.duplicateCheck !== false) {
      const matches = await suggestAwinProductMatches(db, [row]);
      const duplicate = awinDraftDuplicateMessage(matches.get(row.id));
      if (duplicate) throw new AdminError(duplicate, 409);
    }
  }
  let existing: AdminProduct | null = null;
  if (creating && existingMapping) throw new AdminError("Este anúncio já está vinculado a uma ficha. Use a edição do produto.", 409);
  if (!creating) {
    if (typeof input.productId !== "string" || input.productId.length > 400 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.productId)) throw new AdminError("Selecione o produto do catálogo.");
    const snapshot = await db.doc(`products/${input.productId}`).get();
    if (!snapshot.exists) throw new AdminError("Produto não encontrado.", 404);
    existing = adminProductFromData(snapshot.id, snapshot.data()!);
    if (existing.revision !== input.revision) throw new AdminError("A ficha foi alterada. Recarregue antes de salvar.", 409);
    if (existingMapping && existingMapping.productId !== existing.id) throw new AdminError("Este anúncio já pertence a outra ficha. Revise o vínculo existente.", 409);
    if (!awinFeedFresh(feed.updatedAt) || row.inStock === false || row.price === null) throw new AdminError("O feed não confirma um preço recente e disponível. Confira a loja e use a geração manual de link e oferta.");
    await requireAwinIdentity(row, existing.id, existing.revision);
  }
  const curation = curateCatalogProduct(row.name, typeof input.category === "string" ? input.category : "", creating);
  if (creating && !curation.eligible) throw new AdminError("Este item está fora do recorte do ComparaCel: acessórios simples, consumíveis e conteúdo digital não são importados como novas fichas.");
  const category = existing?.category ?? curation.category;
  if (typeof category !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category) || category.length > 140 || (await db.collection("categories").where("slug", "==", category).limit(1).get()).empty) throw new AdminError("Selecione uma categoria cadastrada.");
  if (creating && !row.brand) throw new AdminError("O feed não informou a marca. Cadastre essa ficha manualmente para conferir a marca correta.");
  const storeId = options.storeId ?? await readAwinStoreId(db, programme);
  if (!storeId) throw new AdminError("Vincule a loja ao catálogo antes de importar produtos.");
  const brandId = existing?.brandId ?? options.brandId ?? await ensureImportReference(db, actor, "brands", row.brand);
  const warnings: string[] = [];
  let imageUrl = existing?.imageUrl ?? "";
  if (creating && row.imageUrl) {
    try {
      const image = await fetchImportResource(row.imageUrl, "image");
      const info = await inspectAdminImage(image.bytes, image.contentType);
      const file = getAdminBucket().file(`products/import/${randomUUID()}.${info.extension}`);
      await file.save(image.bytes, { resumable: false, preconditionOpts: { ifGenerationMatch: 0 }, metadata: { contentType: image.contentType, cacheControl: "public,max-age=31536000,immutable", metadata: { firebaseStorageDownloadTokens: randomUUID() } } });
      imageUrl = await getDownloadURL(file);
    } catch { warnings.push("A imagem não pôde ser importada. Envie-a na edição da ficha."); }
  }
  const fresh = awinFeedFresh(feed.updatedAt);
  const price = fresh && row.inStock !== false ? row.price : null;
  if (!fresh) warnings.push("O feed está desatualizado. O rascunho foi criado sem preço disponível.");
  const previous = existing?.offers.find(offer => offer.id === identity.offerId || offer.storeId === storeId && offer.url === row.affiliateUrl);
  const offerId = previous?.id ?? identity.offerId;
  const specs: AdminSpec[] = [["ean", "EAN / GTIN", row.ean], ["mpn", "Código do fabricante", row.mpn], ["modelo", "Modelo", row.model ?? ""]].filter(item => item[2]).map(([slug, name, value], order) => ({ slug, name, value, group: "Identificação", type: "text", unit: "", higherIsBetter: null, order }));
  const technical = extractAwinSpecifications(row, category);
  specs.push(...technical.specs.map(spec => ({ ...spec, order: specs.length + spec.order })));
  // A new sheet is published straight away only when it has everything a visitor
  // needs to compare: a picture, technical specifications and an available price.
  // Anything thinner stays a draft for review instead of becoming an empty page.
  const publishable = Boolean(imageUrl) && technical.specs.length > 0 && price !== null;
  const product: AdminProduct = existing ?? { id: `${slugify(row.name).slice(0, 150).replace(/-$/, "")}-awin-${programme.id}-${identity.externalId.slice(-12)}`, revision: 0, name: row.name, description: row.description, brandId, category, imageUrl, isActive: publishable, overallScore: 0, metaTitle: "", metaDescription: "", specs, offers: [], highlights: [] };
  const value = { ...product, offers: [...product.offers.filter(offer => offer.id !== offerId), { id: offerId, storeId, price, available: price !== null, url: row.affiliateUrl }] };
  const saved = await saveAdminProduct(db, actor, value, creating, Date.now(), { key: identity.key, externalId: identity.externalId, storeId, offerId, awinFeed: { advertiserId: programme.id, feedId: feed.id, productId: row.id, destinationUrl: row.productUrl, updatedAt: feed.updatedAt, ...(creating ? { specEvidence: technical.evidence } : {}) } });
  return { product: saved, created: creating, warnings };
}
