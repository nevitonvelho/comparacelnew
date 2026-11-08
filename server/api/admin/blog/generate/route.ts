import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from "@/lib/admin-api";
import { getAdminDatabase } from "@/lib/firebase/admin";
import { findBlogProducts, readBlogProducts, blogProductPreview } from "@/lib/blog-products";
import { generateBlogContent, type BlogContentType } from "@/lib/openai-blog";
import { AdminError } from "@/lib/admin-model";
import { parseBlogKeywordCsv } from "@/lib/blog-keywords";
export async function POST(request: ServerRequest) {
  try {
    const actor = await requireAdministrator(request, "blog.manage");
    const input = await readAdminJson(request);
    const keywordResearch = input.keywordCsv ? parseBlogKeywordCsv(input.keywordCsv) : [];
    if (input.action === "import-keywords") {
      if (!keywordResearch.length) throw new AdminError("Selecione um CSV de palavras-chave.");
      return ServerResponse.json({ keywords: keywordResearch }, { headers: adminHeaders });
    }
    if (typeof input?.topic !== "string" || !input.topic.trim() || input.topic.length > 1000) throw new AdminError("Informe a pauta (até 1000 caracteres).");
    const contentType: BlogContentType = input.contentType === "informational" || input.contentType === "seo" ? input.contentType : "product-guide";
    if (input.keyword !== undefined && (typeof input.keyword !== "string" || input.keyword.length > 120)) throw new AdminError("A palavra-chave deve ter até 120 caracteres.");
    if (!Array.isArray(input.productIds) || input.productIds.length > 8 || input.productIds.some((id: unknown) => typeof id !== "string" || !/^[a-z0-9-]{1,400}$/.test(id))) throw new AdminError("Selecione até oito produtos.");
    let products = await readBlogProducts([...new Set<string>(input.productIds)]);
    if (!products.length && input.action !== "ideas" && contentType !== "informational" && input.autoProducts !== false) {
      products = (await findBlogProducts(input.topic.trim(), (input.keyword || "").trim())).products;
      if (!products.length) throw new AdminError("Não encontramos produtos com oferta ativa que correspondam à pauta. Ajuste a palavra-chave ou escolha o tipo Informativo para gerar um guia geral.");
    }
    if (!process.env.OPENAI_API_KEY) throw new AdminError("Configure OPENAI_API_KEY no servidor.", 503);
    const db = getAdminDatabase();
    await db.runTransaction(async tx => {
      const ref = db.collection("adminBlogLimits").doc(actor.uid);
      const data = (await tx.get(ref)).data();
      const now = Date.now(), day = new Date(now).toISOString().slice(0,10);
      const count = data?.day === day ? Number(data.count) || 0 : 0;
      if (Number(data?.lastAt) > now - 30000) throw new AdminError("Aguarde 30 segundos entre gerações.", 429);
      if (count >= 100) throw new AdminError("Limite diário de 100 gerações por conta atingido.", 429);
      tx.set(ref, { day, count: count + 1, lastAt: now });
    });
    const result = await generateBlogContent(input.topic.trim(), products, input.action === "ideas", contentType, (input.keyword || "").trim(), keywordResearch);
    return ServerResponse.json({ ...result, products: products.map(blogProductPreview) }, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
