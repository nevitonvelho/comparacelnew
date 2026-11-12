import { getAdminDatabase } from "./firebase/admin";

type Row = { keys?: unknown[]; impressions?: unknown };

/** Paths with search impressions in Search Console rows grouped by page. */
export function searchPathsFromReport(snapshot: unknown): Set<string> | null {
  if (!snapshot || typeof snapshot !== "object") return null;
  const { rows, previousRows } = snapshot as { rows?: unknown; previousRows?: unknown };
  if (!Array.isArray(rows)) return null;
  const paths = new Set<string>();
  for (const row of [...rows, ...(Array.isArray(previousRows) ? previousRows : [])] as Row[]) {
    const url = row?.keys?.[0];
    if (typeof url !== "string" || !(Number(row.impressions) > 0)) continue;
    try { paths.add(decodeURIComponent(new URL(url).pathname).replace(/\/$/, "") || "/"); } catch { /* Ignore malformed report rows. */ }
  }
  return paths;
}

const DAY = 86400000;
const REFRESH = 6 * 3600000, WAIT = 8000, STORED_MAX_AGE = 14 * DAY;

// Pages seen in search during the last 90 days, asked from Search Console itself:
// the report saved by the SEO panel is capped at the 1 MB document limit.
async function liveSearchPaths(now = Date.now()) {
  const { querySearchConsole } = await import("./search-console");
  const day = (offset: number) => new Date(now - offset * DAY).toISOString().slice(0, 10);
  const rows: Row[] = [];
  for (let page = 0; page < 8; page++) {
    const result = await querySearchConsole({ startDate: day(93), endDate: day(3), dimensions: ["page"], rowLimit: 25000, startRow: page * 25000 });
    rows.push(...result.rows);
    if (result.rows.length < 25000) break;
  }
  return searchPathsFromReport({ rows });
}

// A saved report counts only while recent; stale data would drop pages that started ranking since.
async function storedSearchPaths(now = Date.now()) {
  const doc = await getAdminDatabase().collection("adminSeoReports").doc("latest").get();
  const snapshot = doc.exists ? doc.data()?.snapshot : null;
  const fetchedAt = Date.parse(String(snapshot?.fetchedAt ?? ""));
  return Number.isFinite(fetchedAt) && now - fetchedAt < STORED_MAX_AGE ? searchPathsFromReport(snapshot) : null;
}

let current: { value: Set<string> | null; at: number } | null = null;
let pending: Promise<Set<string> | null> | null = null;
function refresh() {
  pending ??= (async () => {
    let value: Set<string> | null = null;
    try { value = await liveSearchPaths(); } catch { /* Fall back to a recent saved report. */ }
    if (!value) try { value = await storedSearchPaths(); } catch { /* No reliable data. */ }
    // Keep the last good answer over a failed refresh.
    if (value || !current?.value) current = { value, at: Date.now() };
    else current = { value: current.value, at: Date.now() };
    return current.value;
  })().finally(() => { pending = null; });
  return pending;
}

/**
 * Null means no reliable search data: callers must then keep every page indexed.
 * Pages never wait on Google: a known answer is served while it refreshes, and a
 * first answer is awaited for a few seconds at most.
 */
export async function readSearchPaths(): Promise<Set<string> | null> {
  if (current) {
    if (Date.now() - current.at > REFRESH) void refresh();
    return current.value;
  }
  return Promise.race([refresh(), new Promise<null>(resolve => setTimeout(() => resolve(null), WAIT))]);
}
