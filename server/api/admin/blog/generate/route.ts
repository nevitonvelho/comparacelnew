import { ServerRequest, ServerResponse } from "@/lib/http";
import { adminFailure, adminHeaders, readAdminJson, requireAdministrator } from "@/lib/admin-api";
import { AdminError } from "@/lib/admin-model";
import { parseBlogKeywordCsv } from "@/lib/blog-keywords";
/** Reads the competitor keyword CSV. The path keeps its old name; article texts are no longer generated here. */
export async function POST(request: ServerRequest) {
  try {
    await requireAdministrator(request, "blog.manage");
    const input = await readAdminJson(request);
    if (input?.action !== "import-keywords") throw new AdminError("A geração de textos foi desativada. Importe o artigo pronto no editor.", 410);
    const keywords = input.keywordCsv ? parseBlogKeywordCsv(input.keywordCsv) : [];
    if (!keywords.length) throw new AdminError("Selecione um CSV de palavras-chave.");
    return ServerResponse.json({ keywords }, { headers: adminHeaders });
  } catch (error) { return adminFailure(error); }
}
