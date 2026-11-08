import "server-only";
import { backendUrl } from "./laravel-api";

export async function googleOAuth(path: "redirect" | "callback", cookie: string, parameters?: URLSearchParams) {
  const url = backendUrl(`/auth/google/${path}`);
  if (parameters) url.search = parameters.toString();
  const response = await fetch(url, { headers: { Accept: "application/json", Cookie: cookie }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000) });
  const body = await response.json().catch(() => null);
  return { status: response.status, body, cookies: response.headers.getSetCookie() };
}
