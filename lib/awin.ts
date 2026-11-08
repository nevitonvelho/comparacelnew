import "server-only";
import { AdminError } from "./admin-model";
import { awinProgramme, awinDestination, awinTrackingUrl, type AwinProgramme } from "./awin-model";

type AwinState = { nextRequestAt: number; cache?: { key: string; expires: number; value: AwinProgramme[] }; pending?: Promise<AwinProgramme[]> };
const globalAwin = globalThis as typeof globalThis & { comparacelAwin?: AwinState };
const state: AwinState = globalAwin.comparacelAwin ??= { nextRequestAt: 0 };
export function awinConfigured() { return Boolean(process.env.AWIN_API_TOKEN && /^\d{1,15}$/.test(process.env.AWIN_PUBLISHER_ID ?? "")); }
export function awinPublisherId() {
  if (!awinConfigured()) throw new AdminError("A conexão com a Awin ainda não foi configurada no servidor.", 503);
  return process.env.AWIN_PUBLISHER_ID!;
}

async function request(path: string, body?: unknown): Promise<unknown> {
  const publisher = awinPublisherId();
  const start = Math.max(Date.now(), state.nextRequestAt);
  if (start - Date.now() > 12000) { const error = new AdminError("A Awin está recebendo várias consultas. Aguarde alguns segundos.", 429); error.retryAfterMs = 15000; throw error; }
  state.nextRequestAt = start + 3100;
  if (start > Date.now()) await new Promise(resolve => setTimeout(resolve, start - Date.now()));
  let response: Response;
  try {
    response = await fetch(`https://api.awin.com/publishers/${publisher}/${path}`, {
      method: body === undefined ? "GET" : "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${process.env.AWIN_API_TOKEN}`, Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new AdminError("Não foi possível acessar a Awin. Tente novamente.", 502); }
  if (!response.ok) {
    await response.body?.cancel();
    throw new AdminError(response.status === 401 || response.status === 403 ? "A Awin recusou o acesso. Confira a conexão e a aprovação da loja." : response.status === 429 ? "Limite de consultas da Awin atingido. Aguarde um minuto." : "A Awin não conseguiu concluir a consulta. Tente novamente.", response.status === 429 ? 429 : 502);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new AdminError("Resposta vazia da Awin.", 502);
  const chunks: Uint8Array[] = []; let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > 4 * 1024 * 1024) { await reader.cancel(); throw new AdminError("A resposta da Awin excedeu o limite de consulta.", 502); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new AdminError("A Awin retornou uma resposta inválida.", 502); }
}

export async function readAwinProgrammes(): Promise<AwinProgramme[]> {
  const publisher = awinPublisherId();
  if (state.cache?.key === publisher && state.cache.expires > Date.now()) return state.cache.value;
  if (state.pending) return state.pending;
  const pending = (async () => {
    const data = await request("programmes?relationship=joined");
    if (!Array.isArray(data)) throw new AdminError("Não foi possível conferir seus programas na Awin.", 502);
    const programmes = data.map(awinProgramme).filter((item): item is AwinProgramme => item !== null);
    state.cache = { key: publisher, expires: Date.now() + 300000, value: programmes };
    return programmes;
  })();
  state.pending = pending;
  try { return await pending; } finally { if (state.pending === pending) state.pending = undefined; }
}
export async function requireAwinProgramme(id: unknown) {
  if (!Number.isSafeInteger(id) || Number(id) <= 0) throw new AdminError("Selecione uma loja aprovada na Awin.");
  const programme = (await readAwinProgrammes()).find(item => item.id === id);
  if (!programme) throw new AdminError("Esta loja não está entre os programas aprovados da sua conta Awin.", 403);
  return programme;
}
export async function generateAwinLink(programme: AwinProgramme, input: unknown) {
  const destinationUrl = awinDestination(input, programme);
  const data = await request("linkbuilder/generate", { advertiserId: programme.id, destinationUrl, parameters: { clickref: "comparacel" }, shorten: false }) as { url?: unknown };
  return { url: awinTrackingUrl(data?.url, awinPublisherId(), programme, destinationUrl), destinationUrl, advertiserId: programme.id };
}
