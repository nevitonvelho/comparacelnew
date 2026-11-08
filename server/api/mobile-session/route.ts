import { ServerRequest, ServerResponse } from "@/lib/http";
import { requestOrigin } from "@/lib/request-origin";
import { AdminError } from "@/lib/admin-model";
import { readAdminBytes } from "@/lib/admin-api";
import { backendRequest, BackendError } from "@/lib/laravel-api";
import { getApplicationUser, accountIdentity } from "@/lib/laravel-identity";
import { createMobileSession, readMobileSession, revokeMobileSession, limitMobileLogin } from "@/lib/mobile-sessions";
const headers = { "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" };
function allowed(request: ServerRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== requestOrigin(request)) throw new AdminError("Origem inválida.", 403);
}
function failure(error: unknown) {
  return ServerResponse.json({ error: error instanceof AdminError ? error.message : error instanceof BackendError && error.status === 409 ? "Esta conta precisa confirmar o vínculo Google no site antes de entrar no app." : "Não foi possível conectar sua conta. Tente novamente." }, { status: error instanceof AdminError || error instanceof BackendError ? error.status : 503, headers });
}
async function verifiedUser(uid: string) {
  let user;
  try { user = await getApplicationUser(uid); }
  catch (error) { if (error instanceof BackendError && [401, 403, 404].includes(error.status)) throw new AdminError("Sua sessão expirou ou foi revogada. Entre novamente.", 401); throw error; }
  const identity = accountIdentity(user);
  if (user.disabled || !identity.email_verified || identity.firebase?.sign_in_provider !== "google.com") throw new AdminError("Use uma conta Google verificada e ativa.", 403);
  return { uid: user.uid, displayName: user.displayName, email: user.email, photoURL: user.photoURL };
}
export async function POST(request: ServerRequest) {
  try {
    allowed(request);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AdminError("Formato inválido.", 400);
    let body;
    try { body = JSON.parse((await readAdminBytes(request, 18000)).toString("utf8")); }
    catch (error) { if (error instanceof AdminError) throw error; throw new AdminError("Pedido inválido.", 400); }
    if (!body || typeof body.googleIdToken !== "string" || !body.googleIdToken || body.googleIdToken.length > 16000) throw new AdminError("Identidade inválida.", 400);
    await limitMobileLogin(request);
    // Read at runtime: Astro replaces NEXT_PUBLIC_* property expressions at build time.
    const key = process.env.MOBILE_AUTH_FIREBASE_API_KEY || Reflect.get(process.env, "NEXT_PUBLIC_FIREBASE_API_KEY");
    if (!key || !process.env.LARAVEL_BACKEND_URL) throw new AdminError("O login do aplicativo ainda precisa ser configurado no servidor.", 503);
    // Resolve the Google identity through the same Firebase project used by existing accounts.
    // Only the server receives the resulting Firebase credential; the app uses our opaque session.
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${encodeURIComponent(key)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ postBody: new URLSearchParams({ id_token: body.googleIdToken, providerId: "google.com" }).toString(), requestUri: requestOrigin(request), returnSecureToken: true }),
    });
    if (!response.ok) throw new AdminError(response.status >= 500 ? "Google indisponível. Tente novamente." : "Não foi possível confirmar sua conta Google.", response.status >= 500 ? 503 : 401);
    const credential = await response.json();
    if (typeof credential.idToken !== "string" || credential.providerId !== "google.com") throw new AdminError("Identidade inválida.", 401);
    // Resolve by the signed Google subject, not by Firebase UID or email.
    const result = await backendRequest<{ user: { uid: string } }>("auth-mobile", { idToken: credential.idToken });
    if (!result.user?.uid) throw new AdminError("Não foi possível autenticar sua conta.", 503);
    const user = await verifiedUser(result.user.uid);
    const session = await createMobileSession(user.uid);
    return ServerResponse.json({ ...session, user }, { headers });
  } catch (error) { return failure(error); }
}
export async function GET(request: ServerRequest) {
  try {
    allowed(request);
    const session = await readMobileSession(request);
    return ServerResponse.json({ user: await verifiedUser(session.uid), expiresAt: session.expiresAt }, { headers });
  } catch (error) { return failure(error); }
}
export async function DELETE(request: ServerRequest) {
  try {
    allowed(request);
    await revokeMobileSession(request);
    return ServerResponse.json({ user: null }, { headers });
  } catch (error) { return failure(error); }
}
