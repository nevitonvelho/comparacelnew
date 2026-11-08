import { timingSafeEqual } from "node:crypto";
import { ServerResponse } from "@/lib/http";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { syncAwinOffers } from "@/lib/awin-sync";
import { invalidateServerCatalog } from "@/lib/server-catalog";
import { AdminError } from "@/lib/admin-model";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET ?? "", expected = `Bearer ${secret}`, provided = request.headers.get("authorization") ?? "";
  const actualBytes = Buffer.from(provided), expectedBytes = Buffer.from(expected);
  if (secret.length < 32 || actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) return ServerResponse.json({ error: "Não autorizado." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const result = await syncAwinOffers(getAdminDatabase());
    if (result.updated || result.hidden || new URL(request.url).searchParams.get("invalidate") === "1") invalidateServerCatalog();
    return ServerResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    invalidateServerCatalog();
    return ServerResponse.json({ error: "Não foi possível atualizar as ofertas Awin." }, { status: error instanceof AdminError ? error.status : 503, headers: { "Cache-Control": "no-store" } });
  }
}
