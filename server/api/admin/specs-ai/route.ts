import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from "@/lib/admin-api";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { adminProductFromData } from "@/lib/admin-store";
import { AdminError, type AdminSpec } from "@/lib/admin-model";
import { hasSpecValue, mergeSpecs, researchProductSpecs, specVocabulary } from "@/lib/openai-specs";

// Completar fichas técnicas com IA. Esta rota só lê e sugere: a gravação passa
// pelo salvamento normal do produto (revisão, validação e auditoria), feito pelo
// editor ou pela fila em massa do painel.

const filledCount = (specs: unknown) => (Array.isArray(specs) ? specs as Record<string, unknown>[] : []).filter(spec => hasSpecValue(String(spec?.display ?? spec?.value_text ?? spec?.value_number ?? spec?.value_bool ?? ""))).length;
const bounded = (value: unknown, min: number, max: number, fallback: number) => { const n = Number(value); return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback; };

// Linhas enviadas pelo editor (ainda não salvas) servem de base para a mesclagem.
function editorSpecs(value: unknown): AdminSpec[] | null {
  if (value === undefined) return null;
  if (!Array.isArray(value) || value.length > 200) throw new AdminError("Especificações enviadas inválidas.");
  return value.map((item, index) => {
    const spec = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const type = spec.type === "number" || spec.type === "bool" ? spec.type : "text";
    const higher = spec.higherIsBetter === true || spec.higherIsBetter === "true" ? true : spec.higherIsBetter === false || spec.higherIsBetter === "false" ? false : null;
    return { slug: String(spec.slug ?? "").slice(0, 200), name: String(spec.name ?? "").slice(0, 200), group: String(spec.group ?? "") || "Especificações", type, value: String(spec.value ?? "").slice(0, 2000), unit: String(spec.unit ?? "").slice(0, 60), higherIsBetter: higher, order: Number(spec.order) || index };
  });
}

export async function POST(request: ServerRequest) {
  try {
    await requireAdministrator(request, "products.edit");
    const input = await readAdminJson(request);
    const db = getAdminDatabase();
    if (input?.action === "candidates") {
      const category = typeof input.category === "string" && /^[a-z0-9-]{1,200}$/.test(input.category) ? input.category : "";
      const onlyActive = input.status !== "all";
      const maxSpecs = bounded(input.maxSpecs, 0, 200, 8);
      const limit = bounded(input.limit, 1, 1000, 100);
      let query = db.collection("products").select("name", "categorySlug", "isActive", "specs", "mergedInto");
      if (category) query = query.where("categorySlug", "==", category);
      if (onlyActive) query = query.where("isActive", "==", true);
      const snapshot = await query.get();
      const matches = snapshot.docs.flatMap(doc => {
        const data = doc.data();
        if (data.mergedInto) return [];
        const specCount = filledCount(data.specs);
        return specCount <= maxSpecs ? [{ id: doc.id, name: String(data.name ?? doc.id), category: String(data.categorySlug ?? ""), specCount }] : [];
      }).sort((a, b) => a.specCount - b.specCount || a.name.localeCompare(b.name, "pt-BR"));
      return ServerResponse.json({ items: matches.slice(0, limit), total: matches.length }, { headers: adminHeaders });
    }
    if (input?.action !== "suggest") throw new AdminError("Ação inválida.");
    const id = typeof input.id === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.id) && input.id.length <= 400 ? input.id : "";
    if (!id) throw new AdminError("Produto inválido.");
    const doc = await db.collection("products").doc(id).get();
    if (!doc.exists) throw new AdminError("Produto não encontrado.", 404);
    const data = doc.data() as Record<string, unknown>;
    if (data.mergedInto) throw new AdminError("Esta ficha foi unida a outra. Edite a ficha de destino.", 409);
    const product = adminProductFromData(doc.id, data);
    const base = editorSpecs(input.specs) ?? product.specs;
    const [brandDoc, peers] = await Promise.all([
      product.brandId ? db.collection("brands").doc(product.brandId).get() : Promise.resolve(null),
      product.category ? db.collection("products").where("categorySlug", "==", product.category).where("isActive", "==", true).select("specs").limit(300).get() : Promise.resolve(null),
    ]);
    const brand = String(brandDoc?.exists ? brandDoc.data()?.name ?? product.brandId : product.brandId);
    const vocabulary = specVocabulary(peers ? peers.docs.filter(peer => peer.id !== id).map(peer => peer.data()) : []);
    const research = await researchProductSpecs({ name: product.name, brand, category: product.category, description: product.description, offerUrls: product.offers.map(offer => offer.url), current: base, vocabulary });
    const merged = mergeSpecs(base, research.specs, vocabulary);
    return ServerResponse.json({ product, specs: merged.specs, added: merged.added, filled: merged.filled, found: research.found, identity: research.identity, sources: research.sources, notes: research.notes, model: research.model }, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
