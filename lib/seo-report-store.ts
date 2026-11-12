import type { Firestore } from "firebase-admin/firestore";

/**
 * The Search Console report saved by the SEO panel. Documents are capped at
 * 1 MB, which the full report outgrew (the sync failed with 413), so rows are
 * split across part documents. The main document keeps the rows with the most
 * impressions, so a reader of that document alone still sees what matters most.
 */
const PART_ROWS = 2500;
type Row = { impressions?: number };
type Report = { rows?: Row[]; previousRows?: Row[]; parts?: number; fetchedAt?: string; [key: string]: unknown };

const partId = (index: number) => `latest-part-${index}`;
const chunks = <T>(list: T[]) => Array.from({ length: Math.ceil(list.length / PART_ROWS) }, (_, index) => list.slice(index * PART_ROWS, (index + 1) * PART_ROWS));
const byImpressions = (rows: Row[] = []) => [...rows].sort((a, b) => (Number(b.impressions) || 0) - (Number(a.impressions) || 0));

export async function saveSeoReport(db: Firestore, snapshot: Report) {
  const reports = db.collection("adminSeoReports");
  const rows = chunks(byImpressions(snapshot.rows)), previous = chunks(byImpressions(snapshot.previousRows));
  const parts = Math.max(rows.length, previous.length, 1);
  const before = Number((await reports.doc("latest").get()).data()?.snapshot?.parts) || 1;
  // One commit: readers never see parts of two different reports.
  const batch = db.batch();
  batch.set(reports.doc("latest"), { snapshot: { ...snapshot, rows: rows[0] ?? [], previousRows: previous[0] ?? [], parts } });
  for (let index = 1; index < parts; index++) batch.set(reports.doc(partId(index)), { fetchedAt: snapshot.fetchedAt ?? null, rows: rows[index] ?? [], previousRows: previous[index] ?? [] });
  for (let index = parts; index < before; index++) batch.delete(reports.doc(partId(index)));
  await batch.commit();
}

/** The whole report; pass the already-read main document to avoid reading it twice. */
export async function readSeoReport(db: Firestore, saved?: { data(): Record<string, unknown> | undefined }) {
  const reports = db.collection("adminSeoReports");
  const snapshot = (saved ?? await reports.doc("latest").get()).data()?.snapshot as Report | undefined;
  const parts = Number(snapshot?.parts) || 1;
  if (!snapshot || parts <= 1) return snapshot;
  const docs = await db.getAll(...Array.from({ length: parts - 1 }, (_, index) => reports.doc(partId(index + 1))));
  const rows = [...(snapshot.rows ?? [])], previousRows = [...(snapshot.previousRows ?? [])];
  for (const doc of docs) {
    const data = doc.data();
    if (!data || data.fetchedAt !== (snapshot.fetchedAt ?? null)) continue;
    rows.push(...(Array.isArray(data.rows) ? data.rows : []));
    previousRows.push(...(Array.isArray(data.previousRows) ? data.previousRows : []));
  }
  return { ...snapshot, rows, previousRows };
}
