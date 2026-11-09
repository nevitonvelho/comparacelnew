import { timingSafeEqual } from "node:crypto";
import { ServerResponse } from "@/lib/http";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { importAwinCatalog } from "@/lib/awin-import";
import { invalidateServerCatalog } from "@/lib/server-catalog";
import { AdminError } from "@/lib/admin-model";

// Unattended import of the linked Awin feeds: existing products receive the offer,
// genuinely new ones become sheets. Authenticated by CRON_SECRET like the other
// scheduled routes; it never accepts a browser session.
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET ?? "", expected = `Bearer ${secret}`, provided = request.headers.get("authorization") ?? "";
  const actualBytes = Buffer.from(provided), expectedBytes = Buffer.from(expected);
  if (secret.length < 32 || actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) return ServerResponse.json({ error: "Não autorizado." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const uid = process.env.AWIN_IMPORT_ACTOR_UID ?? "";
  if (!uid) return ServerResponse.json({ error: "Configure AWIN_IMPORT_ACTOR_UID." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  try {
    const parameters = new URL(request.url).searchParams;
    const advertiser = Number(parameters.get("advertiser")) || undefined;
    const perFeed = Math.min(Math.max(Number(parameters.get("perFeed")) || 25, 1), 50);
    const result = await importAwinCatalog(getAdminDatabase(), { uid }, { advertiserId: advertiser, perFeed });
    if (result.attached || result.created) invalidateServerCatalog();
    return ServerResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return ServerResponse.json({ error: "Não foi possível importar o catálogo Awin." }, { status: error instanceof AdminError ? error.status : 503, headers: { "Cache-Control": "no-store" } });
  }
}
