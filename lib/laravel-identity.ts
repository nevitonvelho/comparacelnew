import "server-only";
import { readMobileSession } from "./mobile-sessions";
import type { ServerRequest } from "@/lib/http";
import { BackendError, backendRequest, backendUrl } from "./laravel-api";
import { getAdminAuth } from "./firebase/admin";
import { AdminError, type AdminIdentity } from "./admin-model";

export type UserRecord = {
  uid: string; email: string | null; displayName: string | null; photoURL: string | null;
  emailVerified: boolean; disabled: boolean; providerData: { providerId: string }[];
  customClaims: Record<string, unknown>; metadata: { creationTime: string; lastSignInTime: string };
};

export function accountIdentity(user: UserRecord): AdminIdentity {
  return { uid: user.uid, email: user.email ?? undefined, email_verified: user.emailVerified,
    admin: user.customClaims?.admin, firebase: { sign_in_provider: user.providerData.some(provider => provider.providerId === "google.com") ? "google.com" : "" } };
}

export async function getSessionAccount(request: ServerRequest): Promise<AdminIdentity | null> {
  const bearer = request.headers.get("authorization");
  if (bearer?.startsWith("Bearer cm1_")) {
    // Consumer app sessions never authorize the administrative API.
    if (!["/api/data", "/api/reactions"].includes(request.urlInfo.pathname)) throw new AdminError("Acesso não permitido.", 403);
    const session = await readMobileSession(request);
    let user: UserRecord;
    try { user = await getApplicationUser(session.uid); }
    catch (error) { if (error instanceof BackendError && [401, 403, 404].includes(error.status)) throw new AdminError("Sua sessão expirou ou foi revogada. Entre novamente.", 401); throw error; }
    if (user.disabled || !user.emailVerified || !user.providerData.some(provider => provider.providerId === "google.com")) throw new AdminError("Sua conta está indisponível. Entre novamente.", 401);
    return { uid: user.uid, email_verified: true, firebase: { sign_in_provider: "google.com" } };
  }
  if (bearer) {
    if (!bearer.startsWith("Bearer ")) throw new AdminError("Sessão inválida.", 401);
    try { return await getAdminAuth().verifyIdToken(bearer.slice(7), true); }
    catch { throw new AdminError("Sua sessão expirou. Entre novamente.", 401); }
  }
  const cookie = request.headers.get("cookie") ?? "";
  const name = process.env.LARAVEL_SESSION_COOKIE || "comparacel_backend_session";
  if (!cookie.split(";").some(part => part.trim().startsWith(`${name}=`))) return null;
  const secret = process.env.LARAVEL_API_TOKEN;
  if (!secret) throw new Error("Backend identity is not configured");
  const response = await fetch(backendUrl("/auth/identity"), {
    headers: { Accept: "application/json", Authorization: `Bearer ${secret}`, Cookie: cookie },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (response.status === 403 || response.status === 401) throw new AdminError("Sua sessão expirou ou foi revogada. Entre novamente.", 401);
  if (!response.ok) throw new Error("Backend session unavailable");
  const { account } = await response.json() as { account: UserRecord | null };
  if (!account) return null;
  if (account.disabled) throw new AdminError("Esta conta está desativada.", 403);
  return accountIdentity(account);
}

export async function getApplicationUser(uid: string): Promise<UserRecord> {
  return (await backendRequest<{ user: UserRecord }>("auth-users", { uid })).user;
}
export async function listApplicationUsers(pageToken?: string): Promise<{ users: UserRecord[]; pageToken?: string }> {
  return backendRequest("auth-users", { pageToken });
}
