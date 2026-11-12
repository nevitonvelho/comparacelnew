import { getAdminDatabase } from "./firebase/admin";
import { unstable_cache } from "./server-cache";

type Row = { keys?: unknown[]; impressions?: unknown };

/** Paths with search impressions in the latest Search Console report synced in the SEO panel. */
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

// Read at most hourly; a failed read returns null so no page is dropped from the index.
export const readSearchPaths = unstable_cache(async (): Promise<Set<string> | null> => {
  try {
    const doc = await getAdminDatabase().collection("adminSeoReports").doc("latest").get();
    return doc.exists ? searchPathsFromReport(doc.data()?.snapshot) : null;
  } catch {
    return null;
  }
}, ["search-visibility-v1"], { revalidate: 3600 });
