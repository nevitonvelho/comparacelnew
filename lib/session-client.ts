import type { AuthUser } from "./auth-user";

let current: AuthUser | null = null;
export function currentSessionUser() { return current; }
export function updateSessionUser(user: AuthUser | null) { current = user; }
export async function readSession(): Promise<AuthUser | null> {
  const response = await fetch("/api/auth/session", { cache: "no-store", credentials: "same-origin" });
  if (!response.ok) throw new Error("Não foi possível verificar sua sessão.");
  return (await response.json()).user ?? null;
}

let pendingLogin: Promise<AuthUser> | null = null;
export function loginWithGoogle(): Promise<AuthUser> {
  if (pendingLogin) return pendingLogin;
  const popup = window.open("/api/auth/google", "comparacel-google-login", "popup,width=520,height=700");
  if (!popup) return Promise.reject(Object.assign(new Error("Popup bloqueado"), { code: "auth/popup-blocked" }));
  const operation = new Promise<AuthUser>((resolve, reject) => {
    let finished = false;
    function finish(error?: Error, user?: AuthUser) {
      if (finished) return;
      finished = true;
      window.removeEventListener("message", receive);
      window.clearInterval(checkClosed);
      window.clearTimeout(expiry);
      popup?.close();
      if (user) resolve(user); else reject(error ?? new Error("Não foi possível entrar."));
    }
    async function receive(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== popup || event.data?.type !== "comparacel-google-login") return;
      if (event.data.ok !== true) { finish(new Error("Não foi possível entrar.")); return; }
      try {
        const user = await readSession();
        if (!user) throw new Error("Sessão não confirmada.");
        finish(undefined, user);
      } catch { finish(new Error("Não foi possível confirmar sua sessão.")); }
    }
    // Allow a queued postMessage to arrive after the popup closes itself.
    let closedAt = 0;
    const checkClosed = window.setInterval(() => {
      if (!popup.closed) return;
      if (!closedAt) closedAt = Date.now();
      if (Date.now() - closedAt > 1500) finish(Object.assign(new Error("Login cancelado"), { code: "auth/popup-closed-by-user" }));
    }, 250);
    const expiry = window.setTimeout(() => finish(new Error("Login expirado. Tente novamente.")), 600000);
    window.addEventListener("message", receive);
  });
  pendingLogin = operation;
  void operation.then(() => { pendingLogin = null; }, () => { pendingLogin = null; });
  return operation;
}
