// Coalesce concurrent catalogue reads in this single server process. Short TTL
// also bounds staleness for changes made by maintenance tools outside Next.
export function createCatalogSnapshot<T>(load: () => Promise<T>, ttlMs = 5000, now = Date.now) {
  let generation = 0;
  let entry: { value: T; expires: number } | undefined;
  let pending: Promise<T> | undefined;
  return {
    get(): Promise<T> {
      if (entry && entry.expires > now()) return Promise.resolve(entry.value);
      if (pending) return pending;
      const started = generation;
      const request = Promise.resolve().then(load).then(value => {
        if (generation === started) entry = { value, expires: now() + ttlMs };
        return value;
      }).finally(() => { if (pending === request) pending = undefined; });
      pending = request;
      return request;
    },
    clear() { generation++; entry = undefined; pending = undefined; },
  };
}
