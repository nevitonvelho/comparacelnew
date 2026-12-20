import { useSyncExternalStore } from 'react';
/** Small observable shared by every island on the page. */
export type Store<T> = { get(): T; set(value: T): void; update(fn: (value: T) => T): void; subscribe(fn: (value: T) => void): () => void; initial: T };
export function writable<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<(value: T) => void>();
  const set = (next: T) => { if (Object.is(next, value)) return; value = next; for (const listener of [...listeners]) listener(value); };
  return { initial, get: () => value, set, update: fn => set(fn(value)), subscribe(fn) { listeners.add(fn); fn(value); return () => { listeners.delete(fn); }; } };
}
export const get = <T,>(store: Store<T>) => store.get();
/** The first client render uses the initial value, so it always matches the server HTML. */
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, () => store.initial);
}
