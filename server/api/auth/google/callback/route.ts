import { randomBytes } from "node:crypto";
import { ServerRequest, ServerResponse } from "@/lib/http";
import { googleOAuth } from "@/lib/laravel-google";
import { requestOrigin } from "@/lib/request-origin";

export async function GET(request: ServerRequest) {
  let ok = false;
  let cookies: string[] = [];
  try {
    const parameters = new URLSearchParams();
    for (const key of ["code", "state", "error"]) {
      const value = request.urlInfo.searchParams.get(key);
      if (value && value.length <= 8000) parameters.set(key, value);
    }
    const result = await googleOAuth("callback", request.headers.get("cookie") ?? "", parameters);
    ok = result.status === 200 && typeof result.body?.user?.uid === "string";
    cookies = result.cookies;
  } catch { /* A failed exchange returns a fixed message without exposing provider details. */ }
  const nonce = randomBytes(18).toString("base64");
  const origin = JSON.stringify(requestOrigin(request)).replaceAll("<", "\\u003c");
  const message = ok ? "Login concluído. Você pode fechar esta janela." : "Não foi possível entrar. Feche esta janela e tente novamente.";
  const response = new ServerResponse(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Login ComparaCel</title><body><p>${message}</p><a href="/">Voltar ao site</a><script nonce="${nonce}">if(window.opener){window.opener.postMessage({type:"comparacel-google-login",ok:${ok}},${origin});window.close();}else{window.location.replace("/");}</script></body></html>`, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'` },
  });
  for (const cookie of cookies) response.headers.append("Set-Cookie", cookie);
  return response;
}
