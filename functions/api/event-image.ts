// Cloudflare Pages Function: GET /api/event-image?url=<arrangörens sida>
// Returnerar en bild-URL som hör till eventet. Själva utläsningen (JSON-LD och
// og:image) ligger i src/lib/event-image.ts och delas med Vite-devservern, så
// att bilderna fungerar både lokalt och i produktion.
//
// Endast bild-URL returneras – webbläsaren laddar bilden direkt från
// arrangörens server, så inget kopieras eller lagras permanent hos oss.

import { resolveEventImage } from "../../src/lib/event-image";
import { edgeCache } from "./cache";

interface Env {
  // reserverad för framtida API-nycklar
}

const CACHE_TTL_SECONDS = 60 * 60 * 24; // 24 h

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

export const onRequestGet: PagesFunction<Env> = async ({ request }) => {
  const requestUrl = new URL(request.url);
  const target = requestUrl.searchParams.get("url");
  if (!target) return json({ error: "Parametern 'url' krävs." }, 400);

  const cacheKey = new Request(
    `https://event-image-cache.hander.internal/?url=${encodeURIComponent(target)}`,
    { method: "GET" },
  );
  const cache = await edgeCache();
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const result = await resolveEventImage(target);
  const body = json(
    { image: result.image ?? null, ...(result.reason ? { reason: result.reason } : {}) },
    200,
    // Saknad bild cachas kortare, så att en tillfälligt nere arrangörssida inte
    // låser fast "ingen bild" ett helt dygn.
    { "cache-control": result.image ? `public, max-age=${CACHE_TTL_SECONDS}` : "public, max-age=1800" },
  );

  if (result.image) void cache.put(cacheKey, body.clone()).catch(() => undefined);
  return body;
};
