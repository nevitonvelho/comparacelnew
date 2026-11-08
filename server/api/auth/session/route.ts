import { ServerRequest, ServerResponse } from "@/lib/http";
import { laravelAuth } from "@/lib/laravel-auth";

const headers = { "Cache-Control": "no-store, private" };

async function handle(request: ServerRequest, method: "GET" | "POST" | "DELETE") {
  // Next may construct an internal localhost URL; browser origin must match the actual Host.
  const host = request.headers.get("host");
  const expectedOrigin = host ? new URL(`${new URL(request.urlInfo.origin).protocol}//${host}`).origin : request.urlInfo.origin;
  if (method !== "GET" && request.headers.get("origin") !== expectedOrigin) {
    return ServerResponse.json({ error: "Origem inválida." }, { status: 403, headers });
  }
  try {
    let idToken: string | undefined;
    if (method === "POST") {
      const raw = await request.text();
      if (raw.length > 18000) return ServerResponse.json({ error: "Pedido inválido." }, { status: 400, headers });
      let body;
      try { body = JSON.parse(raw); }
      catch { return ServerResponse.json({ error: "Pedido inválido." }, { status: 400, headers }); }
      if (!body || typeof body.idToken !== "string" || !body.idToken || body.idToken.length > 16000) return ServerResponse.json({ error: "Identidade inválida." }, { status: 400, headers });
      idToken = body.idToken;
    }
    const result = await laravelAuth(method, request.headers.get("cookie") ?? "", idToken);
    const response = ServerResponse.json(result.body, { status: result.status, headers });
    for (const cookie of result.cookies) response.headers.append("Set-Cookie", cookie);
    return response;
  } catch {
    return ServerResponse.json({ error: "Não foi possível conectar ao backend. Tente novamente." }, { status: 503, headers });
  }
}

export const GET = (request: ServerRequest) => handle(request, "GET");
export const POST = (request: ServerRequest) => handle(request, "POST");
export const DELETE = (request: ServerRequest) => handle(request, "DELETE");
