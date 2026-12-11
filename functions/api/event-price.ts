// Cloudflare Pages Function: GET /api/event-price?url=<arrangörens sida>
// Returnerar prisinformation som hittats på arrangörens egen sida.
// Utläsningen ligger i src/lib/event-price.ts och delas med Vite-devservern,
// så att priset fungerar både lokalt och i produktion.

import { resolveEventPrice } from "../../src/lib/event-price";
import { edgeCache } from "./cache";

const CACHE_TTL_SECONDS = 60 * 60 * 24; // 24 h

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

export const onRequestGet: PagesFunction = async ({ request }) => {
  const requestUrl = new URL(request.url);
  const target = requestUrl.searchParams.get("url");
  if (!target) return json({ error: "Parametern 'url' krävs." }, 400);

  const cacheKey = new Request(
    `https://event-price-cache.hander.internal/?url=${encodeURIComponent(target)}`,
    { method: "GET" },
  );
  const cache = await edgeCache();
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const result = await resolveEventPrice(target);
  const found = result.price !== null;
  const body = json(
    { price: result.price, free: result.free, ...(result.reason ? { reason: result.reason } : {}) },
    200,
    // Saknat pris cachas kortare, så att en tillfälligt nere sida inte låser
    // fast "inget pris" ett helt dygn.
    { "cache-control": `public, max-age=${found ? CACHE_TTL_SECONDS : 1800}` },
  );

  if (found) void cache.put(cacheKey, body.clone()).catch(() => undefined);
  return body;
};
