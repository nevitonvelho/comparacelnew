import "server-only";
import { backendRequest } from "./laravel-api";
import { AdminError } from "./admin-model";
import type { AwinFeedProduct } from "./awin-feed-model";

export type AwinIdentityCheck = { key: string; productId: string; row: AwinFeedProduct };
export type AwinIdentityDecision = { key: string; product_id: string; revision: number; exact: boolean; reasons: string[]; conflicts: string[]; unknown: string[] };

// This endpoint only reads products and compares identities. It never creates
// catalogue decisions, review records, mappings or offers.
export async function checkAwinIdentities(checks: AwinIdentityCheck[]): Promise<AwinIdentityDecision[]> {
  const decisions: AwinIdentityDecision[] = [];
  for (let offset = 0; offset < checks.length; offset += 100) {
    const batch = checks.slice(offset, offset + 100);
    const result = await backendRequest<{ decisions: AwinIdentityDecision[] }>("catalog-match-awin", {
      checks: batch.map(({ key, productId, row }) => ({ key, product_id: productId,
        capture: { name: row.name, brand: row.brand, ean: row.ean, mpn: row.mpn, model: row.model ?? "" } })),
    });
    const received = result?.decisions;
    if (!Array.isArray(received) || received.length !== batch.length || received.some((decision, index) =>
      !decision || typeof decision !== "object" || decision.key !== batch[index].key || decision.product_id !== batch[index].productId ||
      !Number.isSafeInteger(decision.revision) || decision.revision < 0 || typeof decision.exact !== "boolean" ||
      ![decision.reasons, decision.conflicts, decision.unknown].every(values => Array.isArray(values) && values.every(value => typeof value === "string")) ||
      decision.exact && (decision.conflicts.length > 0 || decision.unknown.length > 0))) {
      throw new AdminError("A validação de identidade Awin retornou uma resposta inválida. Nenhuma associação foi autorizada.", 503);
    }
    decisions.push(...received);
  }
  return decisions;
}

export async function requireAwinIdentity(row: AwinFeedProduct, productId: string, revision: number) {
  const [decision] = await checkAwinIdentities([{ key: row.id, productId, row }]);
  if (decision.revision !== revision) throw new AdminError("A ficha mudou durante a análise Awin. Recarregue e confira a oferta novamente.", 409);
  if (!decision.exact) {
    throw new AdminError(`Associação Awin pendente de revisão: ${[...decision.conflicts, ...decision.unknown.map(field => `atributo não confirmado: ${field}`), ...decision.reasons].join(" · ")}. Confira a ficha e o anúncio antes de tentar novamente.`, 409);
  }
}
