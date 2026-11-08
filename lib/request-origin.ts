import type { ServerRequest } from "@/lib/http";

// The reverse proxy preserves Host; Next.js may construct urlInfo with its internal port.
export function requestOrigin(request: Pick<ServerRequest, "headers" | "urlInfo">) {
  const host = request.headers.get("host");
  return host ? new URL(`${request.urlInfo.protocol}//${host}`).origin : request.urlInfo.origin;
}
