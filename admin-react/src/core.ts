import { useCallback, useEffect, useRef, useState } from 'react';

/** Everything the Go shell tells the page. Permissions here only hide controls: the server checks every request. */
export type Boot = {
  base: string; site: string; management: string; uid: string; name: string; email: string;
  role: string; permissions: string[]; nav: { id: string; title: string }[]; page: PageData;
};
export type Ref = { id: string; slug?: string; name?: string; showOnHome?: boolean; homeOrder?: number; representativeProductId?: string; seoTitle?: string; seoDescription?: string };
export type PageData = {
  view: string; module: string; title: string; slug?: string; productId?: string; status?: string; canSave?: boolean;
  references?: Ref[]; brands?: Ref[]; categories?: Ref[]; homeLimit?: number; stats?: any; products?: any; reviews?: any; editor?: any;
};
export type Product = {
  id: string; revision: number; name: string; description: string; brandId: string; category: string; imageUrl: string; isActive: boolean;
  overallScore: number; metaTitle: string; metaDescription: string; specs: Spec[]; offers: Offer[]; highlights: Highlight[];
};
export type Spec = { slug: string; name: string; group: string; type: 'text' | 'number' | 'bool'; value: string; unit: string; higherIsBetter: boolean | null; order: number };
export type Offer = { id: string; storeId: string; price: number | null; url: string; externalId: string; available: boolean };
export type Highlight = { kind: 'pro' | 'con'; text: string };

const readBoot = (doc: Document): Boot | null => {
  const raw = doc.getElementById('admin-config')?.textContent;
  return raw ? JSON.parse(raw) : null;
};
export let boot = readBoot(document)!;
export const can = (permission: string) => boot.permissions.includes(permission) || permission === 'users.manage' && boot.role === 'administrator';

export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
const csrf = () => document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content;

/** Calls an admin operation; Go checks session, CSRF token and permission before forwarding it. */
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(`${boot.base}/servicos/${path}`, {
    method,
    headers: { Accept: 'application/json', 'X-CSRF-TOKEN': csrf(), ...(form || body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || data.message || `Operação não concluída (${response.status}).`, response.status);
  return data;
}
export async function native<T = any>(path: string): Promise<T> {
  const response = await fetch(boot.base + path, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new ApiError('Não foi possível consultar o catálogo.', response.status);
  return response.json();
}

// --- Messages: filled in by <App>, usable from any function.
export const notify = {
  ok: (_: string) => {}, error: (_: string) => {},
  confirm: async (_: { title: string; content?: string; ok: string; danger?: boolean }): Promise<boolean> => false,
};
export const failure = (error: unknown) => notify.error(error instanceof Error && error.message ? error.message : 'Não foi possível concluir a operação.');

// --- Leaving a page with work in progress.
const guards = new Map<symbol, string>();
export function useGuard(active: boolean, text: string) {
  useEffect(() => {
    if (!active) return;
    const key = Symbol(); guards.set(key, text);
    return () => { guards.delete(key); };
  }, [active, text]);
}
/** Drops the pending warnings right before a navigation that follows a successful save. */
export const releaseGuards = () => guards.clear();
addEventListener('beforeunload', event => { if (guards.size) { event.preventDefault(); event.returnValue = ''; } });
const mayLeave = async () => !guards.size || notify.confirm({ title: 'Sair desta página?', content: [...guards.values()][0], ok: 'Sair mesmo assim', danger: true });

// --- Navigation: asks the server for the next page, so its permission checks always run, and swaps only the data.
export const navigation = { show: (_: Boot) => {}, loading: (_: boolean) => {} };
const entry = document.querySelector<HTMLScriptElement>('script[data-app]')?.getAttribute('src');
let ticket = 0, current = location.href;
export async function go(target: string, push = true): Promise<void> {
  const url = new URL(target, location.href);
  if (!await mayLeave()) return;
  const mine = ++ticket;
  navigation.loading(true);
  try {
    const response = await fetch(url, { headers: { Accept: 'text/html' } });
    if (mine !== ticket) return;
    if (response.status === 403) { notify.error('Sua conta não tem permissão para abrir esta página.'); return; }
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (mine !== ticket) return;
    const next = response.ok ? readBoot(doc) : null;
    // Login page, new release or unexpected answer: let the browser open it normally.
    if (!next || doc.querySelector('script[data-app]')?.getAttribute('src') !== entry) { releaseGuards(); location.assign(url); return; }
    document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content = doc.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content;
    releaseGuards();
    boot = next; document.title = doc.title;
    if (push) history.pushState(null, '', url);
    current = url.href;
    navigation.show(next);
    scrollTo(0, 0);
  } catch { if (mine === ticket) notify.error('Sem conexão com o painel. Confira sua internet e tente de novo.'); } finally { if (mine === ticket) navigation.loading(false); }
}
/** Changes the address after a first save, without leaving the editor. */
export function replaceUrl(url: string) { history.replaceState(null, '', url); current = location.href; }
addEventListener('popstate', () => {
  const target = location.href;
  if (target.split('#')[0] === current.split('#')[0]) return;
  if (guards.size) history.pushState(null, '', current);
  void go(target, guards.size > 0);
});

// --- Leaving the account in another tab or on the public site also leaves this one.
let lastCheck = Date.now();
async function checkSession() {
  if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 1500) return;
  lastCheck = Date.now();
  const response = await fetch('/painel/sessao', { headers: { Accept: 'application/json' } }).catch(() => null);
  if (response?.status !== 401) return;
  // Never throw away unsaved work: the person decides when to leave.
  if (guards.size) notify.error('Você saiu da sua conta. Copie o que ainda não salvou e recarregue a página para entrar de novo.');
  else location.reload();
}
addEventListener('focus', checkSession);
document.addEventListener('visibilitychange', checkSession);

// --- Small helpers
export const money = (value: unknown) => value == null || value === '' ? 'Sem preço' : Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const number = (value: unknown) => Number(value || 0).toLocaleString('pt-BR');
export const when = (value: unknown) => { const at = typeof value === 'number' ? value : Date.parse(String(value ?? '')); return at ? new Date(at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''; };
export const lines = (value: string) => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
export const plain = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const slugify = (value: string) => plain(value).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const validSlug = (value: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);
export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export const isHttps = (value: unknown): value is string => { try { return new URL(String(value)).protocol === 'https:'; } catch { return false; } };
/** Catalog images may be stored as a path of the public site. */
export const imageUrl = (value: unknown) => { const raw = String(value ?? '').trim(); const url = raw.startsWith('/') && !raw.startsWith('//') ? boot.site.replace(/\/$/, '') + raw : raw; return isHttps(url) ? url : ''; };
export const refOptions = (items: Ref[] = [], key: 'id' | 'slug' = 'slug') => items.map(item => ({ value: String((key === 'slug' && item.slug) || item.id), label: item.name || item.id }));
export const productUrl = (id: string) => `/painel/produtos/${encodeURIComponent(id)}`;
export async function copy(text: string) { try { await navigator.clipboard.writeText(text); notify.ok('Copiado.'); } catch { notify.error('Não foi possível copiar. Selecione o texto e copie manualmente.'); } }

/** Runs one operation at a time, reporting failures. `busy` is the name of the running one. */
export function useAction() {
  const [busy, setBusy] = useState(''), running = useRef(false);
  const run = useCallback(async (name: string, fn: () => unknown) => {
    if (running.current) return;
    running.current = true; setBusy(name);
    try { await fn(); } catch (error) { failure(error); } finally { running.current = false; setBusy(''); }
  }, []);
  return [busy, run] as const;
}
/** Loads data on mount, with a retry. */
export function useLoad<T>(fn: () => Promise<T>) {
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const load = useRef(fn); load.current = fn;
  const reload = useCallback(async () => {
    set(old => ({ ...old, loading: true, error: undefined }));
    try { set({ data: await load.current(), loading: false }); } catch (error) { set(old => ({ ...old, loading: false, error: error instanceof Error ? error.message : 'Falha ao carregar.' })); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, reload, set: (data: T) => set({ data, loading: false }) };
}

/**
 * A queue kept in this browser, processed one item at a time while the page is open.
 * The item state lives in a ref: the loop must not depend on React's render timing.
 */
export function useQueue<Q>(key: string, initial: Q, restore: (saved: any) => Q | null) {
  const storage = `${key}:${boot.uid}`;
  const [, redraw] = useState(0);
  const ref = useRef<{ data: Q; running: boolean; paused: boolean }>(null as never);
  if (!ref.current) {
    let data = initial;
    try { data = restore(JSON.parse(localStorage.getItem(storage) || 'null')) ?? initial; } catch { /* corrupted: start over */ }
    ref.current = { data, running: false, paused: true };
  }
  const save = useCallback(() => { try { localStorage.setItem(storage, JSON.stringify(ref.current.data)); } catch { /* storage full or blocked */ } redraw(n => n + 1); }, [storage]);
  useEffect(() => () => { ref.current.paused = true; }, []);
  useGuard(ref.current.running, 'Há uma fila em andamento nesta página. Ao sair ela é pausada e você continua depois de onde parou.');
  return {
    ...ref.current, live: ref.current,
    set: (data: Q) => { ref.current.data = data; save(); }, save,
    pause: () => { ref.current.paused = true; redraw(n => n + 1); },
    start: async (loop: (live: { data: Q; paused: boolean }) => Promise<void>) => {
      if (ref.current.running) return;
      ref.current.running = true; ref.current.paused = false; save();
      try { await loop(ref.current); } finally { ref.current.running = false; save(); }
    },
  };
}
