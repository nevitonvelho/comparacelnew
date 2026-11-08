import "server-only";
import { randomUUID } from "node:crypto";
import { FieldPath, type Firestore } from "firebase-admin/firestore";
import { AdminError } from "./admin-model";
import { adminProductFromData, saveAdminProduct } from "./admin-store";
import { awinConfigured, readAwinProgrammes } from "./awin";
import { awinFeedConfigured, readAwinFeeds, readAwinFeedProducts } from "./awin-feed";

export async function syncAwinOffers(db: Firestore) {
  const result = { enabled: awinConfigured() && awinFeedConfigured(), updated: 0, hidden: 0, skipped: 0, failed: 0, deferred: false };
  if (!result.enabled) return result;
  const ref = db.doc("adminAwinFeedSync/job"), lease = randomUUID();
  const cursors = await db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data() ?? {};
    if (Number(old.lockUntil) > Date.now()) throw new AdminError("A atualização Awin já está em andamento.", 429);
    tx.set(ref, { ...old, lease, lockUntil: Date.now() + 330000 });
    return { ...(old.cursors as Record<string, string> | undefined) };
  });
  const deadline = Date.now() + 220000;
  let processed = 0;
  try {
    const programmes = await readAwinProgrammes();
    for (const feed of await readAwinFeeds(programmes)) {
      if (!feed.fresh) { result.skipped++; continue; }
      const programme = programmes.find(item => item.id === feed.advertiserId)!;
      const sources = await db.collection("adminImportSources").where("awinAdvertiserId", "==", programme.id).orderBy(FieldPath.documentId()).get();
      const relevant = sources.docs.filter(item => item.data().awinFeedId === feed.id);
      if (!relevant.length) continue;
      const after = cursors[feed.id] || "";
      const ordered = [...relevant.filter(item => item.id > after), ...relevant.filter(item => item.id <= after)];
      if (!ordered.some(item => item.data().awinFeedUpdatedAt !== feed.updatedAt)) continue;
      const records = new Map((await readAwinFeedProducts(feed, programme)).map(row => [row.id, row]));
      for (const source of ordered) {
        if (Date.now() > deadline || processed >= 2000) { result.deferred = true; break; }
        cursors[feed.id] = source.id;
        const link = source.data();
        if (link.awinFeedUpdatedAt === feed.updatedAt) { result.skipped++; continue; }
        processed++;
        try {
          if (typeof link.productId !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(link.productId) || typeof link.awinOfferId !== "string" || typeof link.awinStoreId !== "string") { result.skipped++; continue; }
          const snapshot = await db.doc(`products/${link.productId}`).get();
          if (!snapshot.exists) { result.skipped++; continue; }
          const product = adminProductFromData(snapshot.id, snapshot.data()!);
          const previous = product.offers.find(offer => offer.id === link.awinOfferId && offer.storeId === link.awinStoreId && offer.externalId === link.externalId);
          if (!previous) { result.skipped++; continue; }
          const row = records.get(String(link.awinProductId));
          const valid = Boolean(row && row.price !== null && row.inStock !== false);
          // Missing stock information cannot reactivate an offer hidden earlier.
          const available = valid && (previous.available || row?.inStock === true);
          const offer = { ...previous, price: valid ? row!.price : previous.price, available };
          const value = { ...product, offers: product.offers.map(item => item.id === offer.id ? offer : item) };
          await saveAdminProduct(db, { uid: "system-awin" }, value, false, Date.now(), { key: source.id, externalId: String(link.externalId), storeId: link.awinStoreId, offerId: offer.id, awinFeed: { advertiserId: programme.id, feedId: feed.id, productId: String(link.awinProductId), destinationUrl: String(link.awinDestinationUrl), updatedAt: feed.updatedAt } });
          if (available) result.updated++; else result.hidden++;
        } catch { result.failed++; }
      }
      if (result.deferred) break;
    }
    await db.runTransaction(async tx => { const current = (await tx.get(ref)).data(); if (current?.lease === lease) tx.set(ref, { lease, cursors, lockUntil: 0, lastAt: new Date(), lastResult: result }); });
    return result;
  } finally {
    await db.runTransaction(async tx => { const current = (await tx.get(ref)).data(); if (current?.lease === lease) tx.set(ref, { ...current, cursors, lockUntil: 0 }); });
  }
}
