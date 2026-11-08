import { ServerRequest, ServerResponse } from "@/lib/http";
import { googleOAuth } from "@/lib/laravel-google";
import { requestOrigin } from "@/lib/request-origin";

const headers = { "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer" };
export async function GET(request: ServerRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site" || request.headers.has("origin") && request.headers.get("origin") !== requestOrigin(request)) {
    return ServerResponse.json({ error: "Origem inválida." }, { status: 403, headers });
  }
  try {
    const result = await googleOAuth("redirect", request.headers.get("cookie") ?? "");
    const target = typeof result.body?.url === "string" ? new URL(result.body.url) : null;
    if (result.status !== 200 || target?.origin !== "https://accounts.google.com" || !target.searchParams.get("state") || !target.searchParams.get("code_challenge")) {
      return ServerResponse.json({ error: "Login Google indisponível. Tente novamente." }, { status: 503, headers });
    }
    const response = ServerResponse.redirect(target);
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    for (const cookie of result.cookies) response.headers.append("Set-Cookie", cookie);
    return response;
  } catch { return ServerResponse.json({ error: "Login Google indisponível. Tente novamente." }, { status: 503, headers }); }
}
