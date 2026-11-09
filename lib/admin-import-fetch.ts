import { AdminError } from "./admin-model";
type Purpose = "amazon" | "image" | "ml-link";
export function allowedImportFetchUrl(raw: string, purpose: Purpose) {
  const url = new URL(raw);
  const hosts = purpose === "amazon" ? ["amazon.com.br", "www.amazon.com.br", "amzn.to"] : purpose === "ml-link" ? ["meli.la", "mercadolivre.com.br", "www.mercadolivre.com.br", "produto.mercadolivre.com.br"] : ["a-static.mlcdn.com.br", "m.media-amazon.com", "images-na.ssl-images-amazon.com", "images-eu.ssl-images-amazon.com", "http2.mlstatic.com", "cf.shopee.com.br", "down-br.img.susercontent.com", "images.kabum.com.br", "images1.kabum.com.br", "images2.kabum.com.br", "images3.kabum.com.br", "d296pbmv9m7g8v.cloudfront.net", "benoit.vtexassets.com", "lojaarno.vteximg.com.br", "arno.vtexassets.com", "lojaarno.vtexassets.com", "www.gigantec.com.br", "gigantec.com.br"];
  const kabumImageHost = purpose === "image" && /^images[0-9]\.kabum\.com\.br$/.test(url.hostname);
  // Awin serves every advertiser's product images from its own numbered CDN, so one
  // pattern covers each programme that gets connected instead of a host per store.
  const awinImageHost = purpose === "image" && /^images[0-9]+\.productserve\.com$/.test(url.hostname);
  if (purpose === "image" && url.protocol === "http:" && (url.hostname === "http2.mlstatic.com" || url.hostname === "images.kabum.com.br" || kabumImageHost)) url.protocol = "https:";
  if (url.protocol !== "https:" || url.username || url.password || url.port || (!hosts.includes(url.hostname) && !kabumImageHost && !awinImageHost && !(purpose==='image'&&url.hostname==='api.comparacel.com.br'&&/^\/api\/v1\/media\/[a-f0-9]{64}$/.test(url.pathname)))) throw new AdminError("A fonte retornou um endereço não permitido.");
  return url;
}
export async function fetchImportResource(raw: string, purpose: Purpose, timeoutMs = 15000) {
  let url = allowedImportFetchUrl(raw, purpose);
  const maximum = purpose === "image" ? 5 * 1024 * 1024 : 3 * 1024 * 1024;
  const signal = AbortSignal.timeout(timeoutMs);
  for (let redirects = 0; redirects <= 5; redirects++) {
    let response: Response;
    try { response = await fetch(url, { redirect: "manual", cache: "no-store", signal, headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36", "Accept-Language": "pt-BR,pt;q=0.9", Accept: purpose === "image" ? "image/*" : "text/html" } }); }
    catch { throw new AdminError("Não foi possível acessar a fonte; tente novamente.", 502); }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location) throw new AdminError("Redirecionamento inválido da fonte.");
      url = allowedImportFetchUrl(new URL(location, url).href, purpose);
      continue;
    }
    if (!response.ok) { await response.body?.cancel(); throw new AdminError(`A fonte recusou o acesso (HTTP ${response.status}).`, 502); }
    if (Number(response.headers.get("content-length")) > maximum) { await response.body?.cancel(); throw new AdminError("Arquivo da fonte excedeu o limite de tamanho."); }
    const reader = response.body?.getReader();
    if (!reader) throw new AdminError("A fonte retornou um arquivo vazio.");
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) { const { value, done } = await reader.read(); if (done) break; length += value.length; if (length > maximum) { await reader.cancel(); throw new AdminError("Arquivo da fonte excedeu o limite de tamanho."); } chunks.push(value); }
    } catch (error) { if (error instanceof AdminError) throw error; throw new AdminError("A transferência da fonte foi interrompida.", 502); }
    return { bytes: Buffer.concat(chunks), url: url.href, contentType: response.headers.get("content-type")?.split(";")[0] ?? "" };
  }
  throw new AdminError("A fonte redirecionou muitas vezes.");
}
