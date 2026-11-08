import "server-only";
import { load } from "cheerio";
import { absoluteUrl, siteUrl } from "./seo";
import { validateSeoPath, type SeoAudit, type SeoAuditCheck } from "./seo-workbench";

export function analyzeSeoHtml(html: string, path: string, status: number, headers: Headers, elapsedMs: number): SeoAuditCheck[] {
  const $ = load(html);
  const main = $("main").first();
  const checks: SeoAuditCheck[] = [];
  const add = (id: string, label: string, pass: boolean, evidence: string, correction: string, ai = false) => checks.push({ id, label, status: pass ? "pass" : "issue", evidence, correction, ai });
  add("http", "Página acessível", status === 200, `HTTP ${status}`, "Revisar disponibilidade, publicação e redirecionamentos.");
  if (status !== 200 || !main.length) {
    if (status === 200) checks.push({ id: "render", label: "Conteúdo principal no HTML", status: "issue", evidence: "Nenhum elemento main encontrado na resposta.", correction: "Verificar renderização no servidor e carregamento do catálogo.", ai: false });
    return checks;
  }
  const title = $("head > title").text().trim() || $("title").not("svg title").first().text().trim();
  const description = $('meta[name="description"]').attr("content")?.trim() || "";
  add("title", "Título da página", Boolean(title) && title.length <= 85, `${title.length} caracteres: ${title}`, "Gerar um título específico e conciso com OpenAI.", true);
  add("meta", "Metadescrição", description.length >= 90 && description.length <= 160, `${description.length} caracteres: ${description}`, "Gerar uma metadescrição específica com OpenAI.", true);
  const canonicals = $('link[rel="canonical"]');
  add("canonical", "URL canônica", canonicals.length === 1 && canonicals.attr("href") === absoluteUrl(path), canonicals.map((_, el) => $(el).attr("href")).get().join(", ") || "Ausente", "Corrigir a URL canônica no template da página.");
  const robots = `${$('meta[name="robots"],meta[name="googlebot"]').map((_, el) => $(el).attr("content")).get().join("; ")}; ${headers.get("x-robots-tag") || ""}`;
  add("indexable", "Diretivas de indexação", !/\b(noindex|none)\b/i.test(robots), robots.trim() || "Sem bloqueio declarado", "Revisar meta robots e X-Robots-Tag. Esta análise não confirma indexação no Google.");
  const headings = main.find("h1");
  add("h1", "Título principal único", headings.length === 1 && Boolean(headings.text().trim()), `${headings.length} H1: ${headings.text().slice(0, 240)}`, "Corrigir a estrutura de títulos do template.");
  add("sections", "Subtítulos de conteúdo", main.find("h2").length > 0, `${main.find("h2").length} subtítulos H2`, "Gerar seções editoriais úteis com títulos H2.", true);
  const images = main.find("img");
  const missing = images.filter((_, el) => !$(el).attr("alt")?.trim()).length;
  add("alt", "Texto alternativo das imagens", images.length > 0 && missing === 0, `${images.length} imagens; ${missing} sem descrição`, "Gerar ALT dos produtos; imagens decorativas podem usar ALT vazio.", true);
  const responsive = images.filter((_, el) => Boolean($(el).attr("srcset")) && (Boolean($(el).attr("sizes")) || Boolean($(el).attr("width")))).length;
  add("responsive", "Imagens responsivas", images.length > 0 && responsive === images.length, `${responsive}/${images.length} imagens com srcset e tamanho`, "Ajustar Next Image, sizes e dimensões no template.");
  const links = new Set<string>();
  main.find("a[href]").each((_, el) => { try { const url = new URL($(el).attr("href")!, siteUrl); if (url.origin === siteUrl && url.pathname !== path && !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/admin")) links.add(url.pathname); } catch { /* unparseable href: skip this link */ } });
  add("links", "Links internos no conteúdo", links.size > 0, `${links.size} destinos internos distintos`, "Adicionar links para fichas e categorias cadastradas.", true);
  const types = new Set<string>(); let invalid = 0;
  const walk = (value: unknown): void => { if (!value || typeof value !== "object") return; if (Array.isArray(value)) { value.forEach(walk); return; } const item = value as Record<string, unknown>; const type = item["@type"]; if (typeof type === "string") types.add(type); if (Array.isArray(type)) type.forEach(t => { if (typeof t === "string") types.add(t); }); Object.values(item).forEach(walk); };
  $('script[type="application/ld+json"]').each((_, el) => { try { walk(JSON.parse($(el).text())); } catch { invalid++; } });
  const expected = path.startsWith("/produto/") ? "Product" : "ItemList";
  add("schema", "Dados estruturados", !invalid && types.has(expected) && types.has("BreadcrumbList"), `${[...types].join(", ") || "Ausentes"}; ${invalid} blocos inválidos`, "Corrigir os dados estruturados do template usando fatos cadastrados. A presença não confirma elegibilidade para resultados avançados.");
  add("social", "Compartilhamento social", Boolean($('meta[property="og:title"]').attr("content")) && Boolean($('meta[property="og:image"]').attr("content")) && Boolean($('meta[name="twitter:card"]').attr("content")), "Verificação de og:title, og:image e twitter:card", "Corrigir os metadados de compartilhamento no template.");
  checks.push({ id: "speed", label: "Desempenho de campo", status: "unknown", evidence: `Resposta HTML em ${elapsedMs} ms nesta consulta. Core Web Vitals não medidos.`, correction: "Medir LCP, INP e CLS com PageSpeed Insights e Search Console.", ai: false });
  return checks;
}

// Only the configured public origin is fetched. No cookies, credentials or arbitrary redirects.
async function readPublic(path: string, maxBytes = 4_000_000) {
  const started = Date.now();
  const response = await fetch(absoluteUrl(path), { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(20000), headers: { "User-Agent": "ComparacelSEO/1.0", Accept: "text/html,application/xml,text/plain" } });
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  if (reader) { try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > maxBytes) throw new Error("Resposta excedeu o limite da auditoria."); chunks.push(value); } } finally { await reader.cancel(); } }
  return { response, text: Buffer.concat(chunks).toString("utf8"), elapsedMs: Date.now() - started };
}
export async function auditSeoPage(path: string): Promise<SeoAudit> {
  validateSeoPath(path);
  const checks: SeoAuditCheck[] = [];
  await Promise.all([
    (async () => { try { const result = await readPublic(path); checks.push(...analyzeSeoHtml(result.text, path, result.response.status, result.response.headers, result.elapsedMs));
      if (result.response.status === 200) {
        const $ = load(result.text);
        const links = [...new Set($("main a[href]").toArray().flatMap(el => { try { const url = new URL($(el).attr("href")!, siteUrl); return url.origin === siteUrl && url.pathname !== path && /^\/(produto|comparar)\/[a-z0-9-]+$/.test(url.pathname) ? [url.pathname] : []; } catch { return []; } }))].slice(0, 5);
        if (links.length) {
          const results = await Promise.all(links.map(async link => { try { const response = await fetch(absoluteUrl(link), { method: "HEAD", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10000) }); return { link, status: response.status }; } catch { return { link, status: 0 }; } }));
          const broken = results.filter(item => item.status >= 400 && ![401, 403, 405, 429].includes(item.status));
          const uncertain = results.some(item => !item.status || item.status >= 300 && item.status < 400 || [401, 403, 405, 429].includes(item.status));
          checks.push({ id: "broken-links", label: "Links internos acessíveis (amostra)", status: broken.length ? "issue" : uncertain ? "unknown" : "pass", evidence: results.map(item => `${item.link}: ${item.status ? `HTTP ${item.status}` : "sem resposta"}`).join("; "), correction: "Revisar os destinos com erro. Amostra de até cinco fichas/comparações; HEAD não confirma o conteúdo dos destinos nem a saúde de todos os links.", ai: false });
        }
      } } catch { checks.push({ id: "fetch", label: "Leitura da página publicada", status: "unknown", evidence: "Não foi possível concluir a leitura dentro dos limites de tempo e tamanho.", correction: "Confira se o site está acessível e tente auditar novamente.", ai: false }); } })(),
    (async () => { try { const result = await readPublic("/robots.txt", 128000); const groups = result.text.split(/\n\s*\n/); const blocking = groups.some(group => /user-agent:\s*\*/i.test(group) && group.split(/\r?\n/).some(line => { const rule = /^disallow:\s*([^#\s]+)/i.exec(line)?.[1]; return rule && (rule === "/" || path.startsWith(rule.replace(/\$$/, ""))); })); checks.push({ id: "robots", label: "robots.txt", status: result.response.status !== 200 || blocking ? "issue" : "unknown", evidence: result.response.status !== 200 ? `HTTP ${result.response.status}` : blocking ? "Possível bloqueio por regra Disallow de User-agent: *." : "Arquivo acessível; nenhuma regra simples de bloqueio detectada para User-agent: *. Regras específicas precisam de validação.", correction: "Conferir regras efetivas no Search Console. A leitura simplificada não substitui a inspeção do Google.", ai: false }); } catch { checks.push({ id: "robots", label: "robots.txt", status: "unknown", evidence: "Leitura indisponível.", correction: "Verificar o arquivo publicado.", ai: false }); } })(),
    (async () => { try { const result = await readPublic("/sitemap.xml", 8_000_000); const $ = load(result.text, { xml: true }); const found = $("url > loc").toArray().some(el => $(el).text() === absoluteUrl(path)); const index = $("sitemapindex").length > 0; checks.push({ id: "sitemap", label: "URL no sitemap", status: found ? "pass" : index ? "unknown" : "issue", evidence: found ? "URL encontrada no sitemap publicado." : index ? "Sitemap dividido em arquivos; cobertura ainda não conferida." : "URL não encontrada ou sitemap indisponível.", correction: "Incluir páginas públicas válidas no sitemap. A inclusão não garante indexação.", ai: false }); } catch { checks.push({ id: "sitemap", label: "URL no sitemap", status: "unknown", evidence: "Leitura indisponível ou arquivo acima do limite.", correction: "Validar o sitemap no Search Console.", ai: false }); } })(),
  ]);
  return { path, url: absoluteUrl(path), checkedAt: new Date().toISOString(), checks: checks.sort((a, b) => a.id.localeCompare(b.id)) };
}
