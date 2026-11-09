import "server-only";
import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { AdminError } from "./admin-model";
import { awinConfigured, readAwinProgrammes } from "./awin";
import { awinFeedConfigured, readAwinFeeds, readAwinFeedProducts } from "./awin-feed";
import { readAwinStoreId } from "./awin-store";
import { suggestAwinProductMatches } from "./awin-match";
import { importAwinFeedProduct } from "./awin-feed-store";
import type { AwinFeedProduct } from "./awin-feed-model";

// Unattended counterpart of the Awin module in the panel. For every linked feed it
// answers the same question the panel asks a human: does this advertisement belong
// to a product already in the catalogue, or is it a new one?
//
// An advertisement is only attached when exactly one product matches it and no other
// advertisement in the batch claims that same product. Anything ambiguous is left
// untouched and counted, because attaching an offer to the wrong sheet is the one
// mistake this catalogue cannot absorb. Rows without a match become new sheets
// through the usual draft path, which keeps the duplicate, curation, brand and
// category checks in importAwinFeedProduct.
export async function importAwinCatalog(db: Firestore, actor: { uid: string; email?: string }, options: { budgetMs?: number; perFeed?: number; advertiserId?: number } = {}) {
  const result = { enabled: awinConfigured() && awinFeedConfigured(), attached: 0, created: 0, ambiguous: 0, skipped: 0, failed: 0, deferred: false, feeds: [] as { advertiserId: number; feedId: string; attached: number; created: number; ambiguous: number }[] };
  if (!result.enabled) return result;

  const ref = db.doc("adminAwinFeedImport/job"), lease = randomUUID();
  const cursors = await db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data() ?? {};
    if (Number(old.lockUntil) > Date.now()) throw new AdminError("A importação Awin já está em andamento.", 429);
    tx.set(ref, { ...old, lease, lockUntil: Date.now() + 330000 });
    return { ...(old.cursors as Record<string, number> | undefined) };
  });

  const deadline = Date.now() + (options.budgetMs ?? 220000);
  const perFeed = options.perFeed ?? 25;
  try {
    const programmes = (await readAwinProgrammes()).filter(programme => !options.advertiserId || programme.id === options.advertiserId);
    for (const feed of await readAwinFeeds(programmes)) {
      if (Date.now() > deadline) { result.deferred = true; break; }
      const programme = programmes.find(item => item.id === feed.advertiserId);
      if (!programme) continue;
      // A feed older than the freshness window carries prices the store no longer
      // honours, and importAwinFeedProduct refuses them anyway.
      if (!feed.fresh) { result.skipped++; continue; }
      const storeId = await readAwinStoreId(db, programme);
      if (!storeId) { result.skipped++; continue; }

      const linked = await db.collection("adminImportSources").where("awinAdvertiserId", "==", programme.id).get();
      const alreadyLinked = new Set(linked.docs.map(doc => String(doc.data().awinProductId ?? "")));
      const records = await readAwinFeedProducts(feed, programme);
      const pending = records.filter(row => !alreadyLinked.has(row.id) && row.price !== null && row.inStock !== false);
      const start = Math.min(Number(cursors[feed.id]) || 0, pending.length);
      const page = pending.slice(start, start + perFeed);
      if (!page.length) { cursors[feed.id] = 0; continue; }

      const suggestions = await suggestAwinProductMatches(db, page);
      // Two advertisements pointing at the same sheet are a variant problem, not a
      // match; the panel applies the same rule before offering a bulk action.
      const claims = new Map<string, number>();
      for (const row of page) {
        const matches = suggestions.get(row.id) ?? [];
        if (matches.length === 1) claims.set(matches[0].id, (claims.get(matches[0].id) ?? 0) + 1);
      }

      const tally = { advertiserId: programme.id, feedId: feed.id, attached: 0, created: 0, ambiguous: 0 };
      for (const row of page) {
        if (Date.now() > deadline) { result.deferred = true; break; }
        const matches = suggestions.get(row.id) ?? [];
        const unique = matches.length === 1 && claims.get(matches[0].id) === 1;
        if (matches.length && !unique) { result.ambiguous++; tally.ambiguous++; continue; }
        try {
          await runImport(db, actor, programme, feed, row, unique ? { action: "offer", productId: matches[0].id, revision: matches[0].revision, confirmed: true } : { action: "draft", confirmed: true });
          if (unique) { result.attached++; tally.attached++; } else { result.created++; tally.created++; }
        } catch (error) {
          // 409 is the catalogue refusing a duplicate or a stale revision, and 400
          // is a row outside the editorial scope. Both are expected on a feed of
          // thousands and must not abort the run.
          if (error instanceof AdminError) result.skipped++; else { result.failed++; if (result.failed > 20) throw error; }
        }
      }
      cursors[feed.id] = start + page.length >= pending.length ? 0 : start + page.length;
      result.feeds.push(tally);
      if (result.deferred) break;
    }
  } finally {
    await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data() ?? {};
      if (current.lease === lease) tx.set(ref, { lease: null, lockUntil: 0, cursors, updatedAt: new Date() });
    });
  }
  return result;
}

function runImport(db: Firestore, actor: { uid: string; email?: string }, programme: Parameters<typeof importAwinFeedProduct>[2], feed: Parameters<typeof importAwinFeedProduct>[3], row: AwinFeedProduct, input: Record<string, unknown>) {
  return importAwinFeedProduct(db, actor, programme, feed, row, input);
}
