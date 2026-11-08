import "server-only";
import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { AdminError } from "./admin-model";
import { adminProductFromData, createAdminReference, saveAdminProduct } from "./admin-store";
import { awinDestination, awinStoreSlug, awinTrackingUrl, mergeAwinOffer, type AwinProgramme } from "./awin-model";

type Actor = { uid: string; email?: string };
export async function readAwinStoreId(db: Firestore, programme: AwinProgramme): Promise<string | null> {
  const mapped = (await db.doc(`adminAwinProgrammes/${programme.id}`).get()).data();
  if (typeof mapped?.storeId === "string" && (await db.doc(`stores/${mapped.storeId}`).get()).exists) return mapped.storeId;
  const stores = await db.collection("stores").where("slug", "==", awinStoreSlug(programme)).limit(1).get();
  return stores.docs[0]?.id ?? null;
}

export async function connectAwinStore(db: Firestore, actor: Actor, programme: AwinProgramme) {
  let storeId = await readAwinStoreId(db, programme);
  if (!storeId) {
    try { storeId = (await createAdminReference(db, actor, { kind: "stores", name: programme.name, slug: awinStoreSlug(programme), website: programme.website })).id; }
    catch (error) {
      if (!(error instanceof AdminError) || error.status !== 409) throw error;
      storeId = await readAwinStoreId(db, programme);
      if (!storeId) throw error;
    }
  }
  await db.doc(`adminAwinProgrammes/${programme.id}`).set({ storeId, advertiserId: programme.id, updatedAt: new Date(), updatedBy: actor.uid });
  return { storeId };
}

export async function saveAwinOffer(db: Firestore, actor: Actor, programme: AwinProgramme, publisherId: string, input: Record<string, unknown>) {
  if (typeof input.productId !== "string" || !input.productId || input.productId.length > 400 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.productId)) throw new AdminError("Selecione uma ficha de produto válida.");
  if (input.confirmed !== true) throw new AdminError("Confirme que o anúncio corresponde ao produto e à variante selecionados.");
  if (input.priceCondition !== "pix" && input.priceCondition !== "standard") throw new AdminError("Selecione a condição do preço informado.");
  const destinationUrl = awinDestination(input.destinationUrl, programme);
  const url = awinTrackingUrl(input.url, publisherId, programme, destinationUrl);
  const storeId = await readAwinStoreId(db, programme);
  if (!storeId) throw new AdminError("Vincule a loja ao catálogo antes de adicionar ofertas.");
  const snapshot = await db.doc(`products/${input.productId}`).get();
  if (!snapshot.exists) throw new AdminError("Produto não encontrado.", 404);
  const product = adminProductFromData(snapshot.id, snapshot.data()!);
  const hash = createHash("sha256").update(destinationUrl).digest("hex").slice(0, 24);
  const externalId = `AWIN${programme.id}-${hash}`;
  const merged = mergeAwinOffer(product, { id: `awin-${programme.id}-${hash}`, storeId, url, price: input.price, revision: input.revision });
  return saveAdminProduct(db, actor, merged, false, Date.now(), { key: `awin-${programme.id}-${hash}`, externalId, storeId, offerId: merged.offers.at(-1)!.id, priceCondition: input.priceCondition });
}
