import { randomBytes } from "node:crypto";
import { ServerRequest, ServerResponse } from "@/lib/http";
import { docsHeaders, requireDocsOwner } from "@/lib/api-docs/access";

const ui = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14";

export async function GET(request: ServerRequest) {
  const denied = await requireDocsOwner(request);
  if (denied) return denied;
  const nonce = randomBytes(18).toString("base64");
  const page = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>API ComparaCel</title>
<link rel="stylesheet" href="${ui}/swagger-ui.css"><style>body{margin:0;background:#fafafa}</style></head>
<body><div id="swagger"></div><script src="${ui}/swagger-ui-bundle.js"></script><script src="${ui}/swagger-ui-standalone-preset.js"></script>
<script nonce="${nonce}">window.ui=SwaggerUIBundle({dom_id:"#swagger",urls:[{name:"Site (Astro) — /api",url:"/api/admin/docs/openapi?spec=site"},{name:"Backend Go",url:"/api/admin/docs/openapi?spec=backend"}],"urls.primaryName":"Site (Astro) — /api",presets:[SwaggerUIBundle.presets.apis,SwaggerUIStandalonePreset],layout:"StandaloneLayout",deepLinking:true,docExpansion:"none",filter:true,tryItOutEnabled:false,withCredentials:true,persistAuthorization:false});</script></body></html>`;
  return new ServerResponse(page, {
    status: 200,
    headers: {
      ...docsHeaders,
      "Content-Type": "text/html; charset=utf-8",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}' https://cdn.jsdelivr.net; style-src 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: https://cdn.jsdelivr.net; connect-src 'self'; font-src https://cdn.jsdelivr.net; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
    },
  });
}
