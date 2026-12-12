// Cloudflare Pages Function: GET /sitemap.xml
// Bygger sitemapen vid förfrågan, så att den innehåller de event som faktiskt
// finns just nu. Passerade event tas bort automatiskt. Svaret cachas i tre
// timmar, så besökare och sökrobotar inte hämtar API:et varje gång.

import { fetchVisitStockholmEvents } from "../src/lib/visitstockholm";
import { edgeCache } from "./api/cache";

const SITE = "https://tagalongwith.me";
const CACHE_TTL_SECONDS = 60 * 60 * 3;
const UPSTREAM_TIMEOUT_MS = 20_000;
const MAX_EVENTS = 4000;

type Page = { path: string; priority: string; changefreq: string };

const PAGES: Page[] = [
  { path: "/", priority: "1.0", changefreq: "daily" },
  { path: "/evenemang-stockholm", priority: "0.9", changefreq: "daily" },
  { path: "/aktiviteter-stockholm", priority: "0.9", changefreq: "weekly" },
  { path: "/saker-att-gora-idag", priority: "0.9", changefreq: "daily" },
  { path: "/aktiviteter-med-vanner", priority: "0.8", changefreq: "weekly" },
  { path: "/karta", priority: "0.8", changefreq: "daily" },
];

const today = () => new Date().toISOString().slice(0, 10);

const escapeXml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

function urlEntry(loc: string, lastmod: string, changefreq: string, priority: string): string {
  return (
    `<url><loc>${escapeXml(loc)}</loc><lastmod>${lastmod}</lastmod>` +
    `<changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`
  );
}

function xmlResponse(entries: string[]): Response {
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    entries.join("") +
    "</urlset>";
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": `public, max-age=${CACHE_TTL_SECONDS}`,
    },
  });
}

/** Sitemap utan event – används om API:et inte svarar, så att sidan aldrig blir tom. */
function staticEntries(): string[] {
  const day = today();
  return PAGES.map((page) => urlEntry(`${SITE}${page.path}`, day, page.changefreq, page.priority));
}

export const onRequestGet: PagesFunction = async ({ request }) => {
  const cacheKey = new Request(new URL("/sitemap.xml", request.url).toString(), { method: "GET" });
  const cache = await edgeCache();
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const day = today();
  const entries = staticEntries();
  try {
    const events = await fetchVisitStockholmEvents(AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), {
      maxPages: 45,
    });
    const seen = new Set<string>();
    let added = 0;
    for (const event of events) {
      if (added >= MAX_EVENTS) break;
      // Bara kommande event. Ett passerat event ska inte föreslås igen.
      if (!event.date || event.date < day) continue;
      if (seen.has(event.id)) continue;
      seen.add(event.id);
      entries.push(urlEntry(`${SITE}/event/${encodeURIComponent(event.id)}`, day, "weekly", "0.6"));
      added += 1;
    }
  } catch {
    // API:et svarar inte: skicka sidorna utan event i stället för ett fel.
  }

  const response = xmlResponse(entries);
  void cache.put(cacheKey, response.clone()).catch(() => undefined);
  return response;
};
