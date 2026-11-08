import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminHeaders, adminFailure, requireAdministrator, readAdminJson } from "@/lib/admin-api";
import { AdminError } from "@/lib/admin-model";
import { readAwinProgrammes, requireAwinProgramme } from "@/lib/awin";
import { awinFeedConfigured, publicAwinFeed, readAwinFeeds, readAwinFeedProducts } from "@/lib/awin-feed";
import { importAwinFeedProduct } from "@/lib/awin-feed-store";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { invalidateServerCatalog } from "@/lib/server-catalog";
import { claimImportBudget } from "@/lib/admin-import-budget";
import { findAwinCatalogDuplicateGroups, signAwinExactMatch, suggestAwinProductMatches, verifyAwinExactMatch } from "@/lib/awin-match";
import { rankAwinCatalogMatches } from "@/lib/awin-rag";
import type { AwinFeedProduct } from "@/lib/awin-feed-model";

export async function GET(request: ServerRequest) {
  try {
    const account = await requireAdministrator(request, "import.manage");
    if (request.urlInfo.searchParams.get("audit") === "duplicates") {
      await requireAdministrator(request, "products.view");
      return ServerResponse.json(await findAwinCatalogDuplicateGroups(getAdminDatabase()), { headers: adminHeaders });
    }
    if (!awinFeedConfigured()) return ServerResponse.json({ configured: false, feeds: [], products: [], total: 0 }, { headers: adminHeaders });
    const programmes = await readAwinProgrammes();
    const feeds = await readAwinFeeds(programmes);
    const id = request.urlInfo.searchParams.get("feedId");
    if (!id) return ServerResponse.json({ configured: true, feeds: feeds.map(publicAwinFeed), products: [], total: 0 }, { headers: adminHeaders });
    const feed = feeds.find(item => item.id === id);
    const programme = programmes.find(item => item.id === feed?.advertiserId);
    if (!feed || !programme) throw new AdminError("Selecione um feed de uma loja aprovada.", 403);
    const rawPage = Number(request.urlInfo.searchParams.get("page") || 1);
    if (!Number.isSafeInteger(rawPage) || rawPage < 1 || rawPage > 10000) throw new AdminError("Página inválida.");
    const term = (request.urlInfo.searchParams.get("q") ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    if (term.length > 200) throw new AdminError("Use uma busca de até 200 caracteres.");
    const records = (await readAwinFeedProducts(feed, programme)).filter(row => !term || `${row.name} ${row.brand} ${row.ean} ${row.mpn} ${row.model ?? ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(term));
    if (request.urlInfo.searchParams.get("match") === "exact") {
      if (!feed.fresh) throw new AdminError("O feed precisa estar atualizado para vincular ofertas em lote.");
      const allSuggestions = await suggestAwinProductMatches(getAdminDatabase(), records, false);
      const eligible = records.flatMap(row => {
        const matches = allSuggestions.get(row.id) ?? [];
        return matches.length && matches.every(match => match.exact) && row.price !== null && row.inStock !== false ? [{ row, matches }] : [];
      });
      const byProduct = new Map<string, number>();
      for (const item of eligible) if (item.matches.length === 1) byProduct.set(item.matches[0].id, (byProduct.get(item.matches[0].id) ?? 0) + 1);
      const unique = eligible.filter(item => item.matches.length === 1 && byProduct.get(item.matches[0].id) === 1).map(item => ({ row: item.row, match: item.matches[0] }));
      const linked = await getAdminDatabase().collection("adminImportSources").where("awinAdvertiserId", "==", programme.id).get();
      const alreadyLinked = new Set(linked.docs.filter(doc => doc.data().awinFeedId === feed.id && doc.data().awinFeedUpdatedAt === feed.updatedAt).map(doc => String(doc.data().awinProductId)));
      const pending = unique.filter(item => !alreadyLinked.has(item.row.id));
      const matches: { feedProductId: string; feedProductName: string; productId: string; productName: string; price: number; reason: string; token: string }[] = [];
      const db = getAdminDatabase();
      for (let offset = 0; offset < pending.length; offset += 50) {
        const pageMatches = await Promise.all(pending.slice(offset, offset + 50).map(async ({ row, match }) => {
          const product = await db.doc(`products/${match.id}`).get();
          if (!product.exists) return null;
          const revision = Number(product.data()?.adminRevision) || 0;
          if (revision !== match.revision) return null;
          return { feedProductId: row.id, feedProductName: row.name, productId: match.id, productName: match.name, price: row.price!, reason: match.reason,
            token: signAwinExactMatch({ uid: account.uid, feedId: feed.id, advertiserId: programme.id, feedVersion: feed.updatedAt, feedProductId: row.id, productId: match.id, revision, price: row.price! }) };
        }));
        matches.push(...pageMatches.filter((match): match is NonNullable<typeof match> => match !== null));
      }
      const ambiguous = eligible.filter(item => item.matches.length > 1).length + eligible.filter(item => item.matches.length === 1 && byProduct.get(item.matches[0].id)! > 1).length;
      const linkedCount = unique.length - pending.length;
      return ServerResponse.json({ configured: true, matches, exact: matches.length, alreadyLinked: linkedCount, ambiguous, unmatched: records.length - matches.length - linkedCount - ambiguous }, { headers: adminHeaders });
    }
    const page = records.slice((rawPage - 1) * 20, rawPage * 20);
    const suggestions = await suggestAwinProductMatches(getAdminDatabase(), page);
    return ServerResponse.json({ configured: true, feeds: feeds.map(publicAwinFeed), products: page.map(row => ({ ...row, description: row.description.slice(0, 1000), imageUrl: "", suggestions: suggestions.get(row.id) ?? [] })), total: records.length, page: rawPage, pageSize: 20 }, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
export async function POST(request: ServerRequest) {
  let release: (() => Promise<unknown>) | undefined;
  try {
    const actor = await requireAdministrator(request, "import.manage");
    const input = await readAdminJson(request);
    if (!input || !["draft", "offer", "bulk", "rag"].includes(input.action) || typeof input.feedId !== "string") throw new AdminError("Selecione um produto do feed.");
    const permission = input.action === "draft" ? "products.create" : input.action === "rag" ? "products.view" : "products.edit";
    const writeAccess = await requireAdministrator(request, permission);
    const programme = await requireAwinProgramme(input.advertiserId);
    const feed = (await readAwinFeeds([programme])).find(item => item.id === input.feedId);
    if (!feed) throw new AdminError("O feed não pertence à loja selecionada.", 403);
    if (input.action === "rag") {
      if (!Array.isArray(input.feedProductIds) || input.feedProductIds.length < 1 || input.feedProductIds.length > 20 || input.feedProductIds.some((id: unknown) => typeof id !== "string") || new Set(input.feedProductIds).size !== input.feedProductIds.length) throw new AdminError("Selecione de 1 a 20 anúncios para analisar.");
      const db = getAdminDatabase(); release = await claimImportBudget(db, writeAccess.uid);
      const feedProductIds = input.feedProductIds as string[];
      const records = await readAwinFeedProducts(feed, programme), rows = feedProductIds.map((id: string) => records.find((row: AwinFeedProduct) => row.id === id));
      if (rows.some(row => !row)) throw new AdminError("Um anúncio não está mais disponível. Consulte o catálogo novamente.", 409);
      const validRows = rows as NonNullable<typeof rows[number]>[];
      const candidates = await suggestAwinProductMatches(db, validRows);
      const ranked = await rankAwinCatalogMatches(validRows, candidates);
      const names = new Map(validRows.map(row => [row.id, row.name]));
      return ServerResponse.json({ suggestions: ranked.map(result => ({ ...result, feedProductName: names.get(result.feedProductId), candidates: (candidates.get(result.feedProductId) ?? []).map(({ id, name, score, reason }) => ({ id, name, score, reason })) })) }, { headers: adminHeaders });
    }
    if (input.action === "bulk") {
      if (!Array.isArray(input.matches) || input.matches.length < 1 || input.matches.length > 50 || input.confirmed !== true) throw new AdminError("Confirme um lote de até 50 correspondências exatas.");
      if (!feed.fresh) throw new AdminError("O feed está desatualizado. Nenhuma oferta foi vinculada.");
      const claims = (input.matches as unknown[]).map(token => verifyAwinExactMatch(token, writeAccess.uid));
      if (claims.some(claim => claim.feedId !== feed.id || claim.advertiserId !== programme.id || claim.feedVersion !== feed.updatedAt) || new Set(claims.map(claim => claim.feedProductId)).size !== claims.length || new Set(claims.map(claim => claim.productId)).size !== claims.length) throw new AdminError("O catálogo mudou ou contém anúncios repetidos. Atualize a análise antes de continuar.", 409);
      const rows = new Map((await readAwinFeedProducts(feed, programme)).map(row => [row.id, row]));
      if (claims.some(claim => { const row = rows.get(claim.feedProductId); return !row || row.price !== claim.price || row.price === null || row.inStock === false; })) throw new AdminError("Preço ou disponibilidade mudou. Atualize a análise antes de continuar.", 409);
      const db = getAdminDatabase(); release = await claimImportBudget(db, writeAccess.uid, 0);
      let updated = 0, skipped = 0;
      for (const claim of claims) {
        const snapshot = await db.doc(`products/${claim.productId}`).get();
        if (!snapshot.exists || (Number(snapshot.data()?.adminRevision) || 0) !== claim.revision) { skipped++; continue; }
        try {
          await importAwinFeedProduct(db, writeAccess, programme, feed, rows.get(claim.feedProductId)!, { action: "offer", productId: claim.productId, revision: claim.revision, confirmed: true, priceCondition: "standard" });
          updated++;
        } catch (error) { if (error instanceof AdminError && error.status === 409) skipped++; else throw error; }
      }
      if (updated) invalidateServerCatalog();
      return ServerResponse.json({ updated, skipped }, { headers: adminHeaders });
    }
    if (typeof input.feedProductId !== "string") throw new AdminError("Selecione um produto do feed.");
    const row = (await readAwinFeedProducts(feed, programme)).find(item => item.id === input.feedProductId);
    if (!row) throw new AdminError("O produto não está mais disponível neste feed.", 404);
    if (input.feedVersion !== feed.updatedAt || input.expectedPrice !== row.price) throw new AdminError("O catálogo ou preço mudou. Consulte o feed novamente antes de importar.", 409);
    const db = getAdminDatabase(); release = await claimImportBudget(db, actor.uid);
    const result = await importAwinFeedProduct(db, actor, programme, feed, row, input);
    invalidateServerCatalog();
    return ServerResponse.json(result, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
  finally { if (release) await release().catch(() => console.error("Falha ao liberar importação Awin")); }
}
