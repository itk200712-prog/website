import hubHtml from "./hub.html";
import { headers } from "next/headers";
import { renderHubDocument } from "@/lib/hub-document";

export const dynamic = "force-dynamic";
// Direct URL only: /hub, /si/hub and /en/hub rewrite here. Never link in navigation.
export async function GET() {
  const requestHeaders = await headers();
  const nonce = requestHeaders.get("x-nonce") ?? "";
  return new Response(renderHubDocument(hubHtml, nonce), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Nonced documents must never be shared between requests by CDN caches.
      "cache-control": "no-store, private",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
