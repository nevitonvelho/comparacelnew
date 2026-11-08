import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { getAdminDatabase } from "./firebase/admin";
import { AdminError } from "./admin-model";

export const mobileLifetime = 30 * 24 * 60 * 60 * 1000;
export const mobileTokenPattern = /^cm1_[a-f0-9]{64}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export function mobileToken(request: { headers: Headers }) {
  const value = request.headers.get("authorization") ?? "";
  const token = value.startsWith("Bearer ") ? value.slice(7) : "";
  if (!mobileTokenPattern.test(token)) throw new AdminError("Sessão inválida. Entre novamente.", 401);
  return token;
}
export async function createMobileSession(uid: string, now = Date.now()) {
  const token = `cm1_${randomBytes(32).toString("hex")}`;
  const expiresAt = now + mobileLifetime;
  await getAdminDatabase().doc(`mobileSessions/${hash(token)}`).create({ uid, createdAt: new Date(now), expiresAt: new Date(expiresAt) });
  return { token, expiresAt };
}
export async function readMobileSession(request: { headers: Headers }, now = Date.now()) {
  const token = mobileToken(request);
  const record = (await getAdminDatabase().doc(`mobileSessions/${hash(token)}`).get()).data();
  const expiresAt = record?.expiresAt?.toMillis?.();
  if (!record || typeof record.uid !== "string" || !Number.isFinite(expiresAt) || expiresAt <= now) throw new AdminError("Sua sessão expirou. Entre novamente.", 401);
  return { uid: record.uid, expiresAt: expiresAt as number };
}
export async function revokeMobileSession(request: { headers: Headers }) {
  await getAdminDatabase().doc(`mobileSessions/${hash(mobileToken(request))}`).delete();
}
export async function limitMobileLogin(request: { headers: Headers }, now = Date.now()) {
  // The production reverse proxy replaces this header. Never accept client-selected identities.
  const ip = (request.headers.get("x-real-ip") || (request.headers.get("x-forwarded-for") ?? "unknown").split(",").at(-1) || "unknown").trim().slice(0, 128);
  const ref = getAdminDatabase().doc(`mobileSessionLimits/${hash(ip)}`);
  const allowed = await getAdminDatabase().runTransaction(async transaction => {
    const previous = (await transaction.get(ref)).data();
    const until = previous?.until?.toMillis?.() ?? 0;
    const count = until > now ? Number(previous?.count ?? 0) : 0;
    if (count >= 10) return false;
    transaction.set(ref, { count: count + 1, until: new Date(until > now ? until : now + 10 * 60 * 1000) });
    return true;
  });
  if (!allowed) throw new AdminError("Muitas tentativas. Aguarde alguns minutos.", 429);
}
