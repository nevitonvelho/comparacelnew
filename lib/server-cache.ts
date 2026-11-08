// Data remains on the server. TTL mirrors the public data reads;
// failures are never cached. Bound entries to avoid unbounded per-slug growth.
const stores = new Set<Map<string, { until: number; value: Promise<unknown> }>>();
export function unstable_cache<T extends (...args: any[]) => Promise<any>>(fn: T, _keys?: string[], options?: { revalidate?: number; tags?: string[] }): T {
  const entries = new Map<string, { until: number; value: Promise<unknown> }>();
  stores.add(entries);
  return ((...args: Parameters<T>) => {
    const key = JSON.stringify(args);
    const entry = entries.get(key);
    if (entry && entry.until > Date.now()) return entry.value;
    if (entries.size >= 512) entries.delete(entries.keys().next().value!);
    const value = Promise.resolve().then(() => fn(...args)).catch(error => { entries.delete(key); throw error; });
    entries.set(key, { until: Date.now() + (options?.revalidate ?? 60) * 1000, value });
    return value;
  }) as T;
}
export function revalidateTag(..._args: unknown[]) { for (const entries of stores) entries.clear(); }
export const revalidatePath = revalidateTag;

// Public reads already have explicit bounded caches; this wrapper adds no global storage.
export function cache<T extends (...args: any[]) => any>(fn: T): T { return fn; }
