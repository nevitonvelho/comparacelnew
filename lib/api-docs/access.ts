import { ServerRequest, ServerResponse } from "@/lib/http";
import { requireAdministrator } from "@/lib/admin-api";

export const docsHeaders = { "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };

/** API docs are visible only to the owner account (ADMIN_EMAILS or the admin claim).
 * Everyone else, including other administrators, gets a plain 404 so the page's
 * existence is not revealed. */
export async function requireDocsOwner(request: ServerRequest): Promise<Response | null> {
  try {
    const account = await requireAdministrator(request);
    if (account.access.owner) return null;
  } catch { /* fall through to 404 */ }
  return ServerResponse.json({ error: "Rota não encontrada." }, { status: 404, headers: docsHeaders });
}
