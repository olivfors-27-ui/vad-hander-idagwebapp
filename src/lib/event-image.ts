/**
 * Hittar en bild som hör till ett event genom att läsa arrangörens egen sida.
 *
 * Visit Stockholms API innehåller inga bildfält alls (bara titel, beskrivning,
 * plats, tider och external_website_url), så bilden måste hämtas från
 * arrangörens webbplats: först JSON-LD (schema.org/Event), sedan og:image /
 * twitter:image, och sist den första rimliga innehållsbilden på sidan.
 * Vi returnerar bara bildens URL – webbläsaren laddar bilden direkt från
 * arrangören, så inget kopieras eller lagras hos oss.
 *
 * Delas av Cloudflare-funktionen (functions/api/event-image.ts) och av
 * Vite-devservern, så att bilderna syns även lokalt.
 */

const FETCH_TIMEOUT_MS = 8000;
// Riktiga arrangörssidor med byggare/inline-data kan vara stora; bildtaggarna
// ligger i <head>, så vi läser bara början av sidan.
const MAX_HTML_BYTES = 1_500_000;

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const BLOCKED_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);

/** Tillåten http(s)-URL som inte pekar på en lokal adress, annars undefined. */
export function normalizeTargetUrl(value: string): URL | undefined {
  try {
    const url = new URL(value.trim());
    if (!ALLOWED_PROTOCOLS.has(url.protocol)) return undefined;
    if (BLOCKED_HOSTS.has(url.hostname)) return undefined;
    return url;
  } catch {
    return undefined;
  }
}

/**
 * Bild-URL som absolut adress. Arrangörssidor använder ofta relativa sökvägar
 * (/bild.jpg) eller protokollrelativa (//cdn.example.com/bild.jpg) – de måste
 * lösas mot sidans adress för att bli användbara.
 */
function normalizeImageUrl(value: unknown, base?: string): string | undefined {
  const candidates: unknown[] = Array.isArray(value) ? value : [value];
  for (const candidate of candidates) {
    let raw: unknown = candidate;
    if (candidate && typeof candidate === "object") {
      const record = candidate as Record<string, unknown>;
      raw = record["url"] ?? record["contentUrl"] ?? record["@id"];
    }
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    let absolute: string;
    if (/^https?:\/\//i.test(trimmed)) absolute = trimmed;
    else if (trimmed.startsWith("//")) absolute = `https:${trimmed}`;
    else if (trimmed.startsWith("/") && base) absolute = new URL(trimmed, base).toString();
    else if (base) absolute = new URL(trimmed, base).toString();
    else continue;

    const url = normalizeTargetUrl(absolute);
    if (url) return url.toString();
  }
  return undefined;
}

/** Samla bildnoder ur ett JSON-LD-record – följt @id-referenser mot @graph. */
function collectImages(
  record: Record<string, unknown>,
  graphIndex: Map<string, Record<string, unknown>>,
  base: string,
): string[] {
  const images: string[] = [];
  const queue: unknown[] = [record["image"], record["photo"], record["thumbnailUrl"]];
  while (queue.length > 0) {
    const current = queue.shift();
    if (typeof current === "string") {
      // @id-referens till en annan nod i grafen (t.ex. ImageObject)
      const referenced = graphIndex.get(current);
      if (referenced) {
        queue.push(referenced["url"], referenced["contentUrl"], referenced["@id"]);
        continue;
      }
      const found = normalizeImageUrl(current, base);
      if (found) images.push(found);
    } else if (Array.isArray(current)) {
      queue.push(...current);
    } else if (current && typeof current === "object") {
      const nested = current as Record<string, unknown>;
      queue.push(nested["url"], nested["contentUrl"], nested["@id"]);
    }
  }
  return images;
}

/** Leta JSON-LD-block och plocka Event-bilder (inkl. offers-baserade sidor). */
export function imagesFromJsonLd(html: string, base?: string): string[] {
  const images: string[] = [];
  const scriptPattern = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptPattern.exec(html)) !== null) {
    try {
      const payload = match[1];
      if (!payload) continue;
      const parsed: unknown = JSON.parse(payload.trim());
      const nodes: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const record = node as Record<string, unknown>;
        const graph = Array.isArray(record["@graph"])
          ? (record["@graph"] as Record<string, unknown>[])
          : [];
        // Index för @id-referenser (yoast/wpseo-grafer refererar ImageObject via @id)
        const graphIndex = new Map<string, Record<string, unknown>>();
        for (const child of graph) {
          if (!child || typeof child !== "object") continue;
          const id = child["@id"];
          if (typeof id === "string") graphIndex.set(id, child);
        }
        images.push(...collectImages(record, graphIndex, base ?? ""));
        for (const child of graph) {
          if (!child || typeof child !== "object") continue;
          const childRecord = child as Record<string, unknown>;
          // Event-noder först, men även andra noder kan bära en användbar bild.
          if (!String(childRecord["@type"] ?? "").includes("Event")) continue;
          images.push(...collectImages(childRecord, graphIndex, base ?? ""));
        }
      }
    } catch {
      // Ogiltigt JSON-LD i det här blocket – fortsätt med nästa.
    }
  }
  return images;
}

export function imageFromMeta(html: string, base?: string): string | undefined {
  const patterns = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      const normalized = normalizeImageUrl(match[1], base);
      if (normalized) return normalized;
    }
  }
  return undefined;
}

/**
 * Sista utväg: första bilden på sidan som ser ut som innehåll (inte logotyp,
 * ikon eller spårningspixel). Används bara när sidan saknar og:image/JSON-LD.
 */
export function imageFromContent(html: string, base: string): string | undefined {
  const imgPattern = /<img\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = imgPattern.exec(html)) !== null) {
    const attrs = match[1] ?? "";
    const src = attrs.match(/\bsrc=["']([^"']+)["']/i)?.[1];
    if (!src) continue;
    if (/\b(logo|icon|avatar|sprite|placeholder|pixel|spacer|badge)\b/i.test(src)) continue;
    const width = Number(attrs.match(/\bwidth=["']?(\d+)/i)?.[1] ?? 0);
    const height = Number(attrs.match(/\bheight=["']?(\d+)/i)?.[1] ?? 0);
    if ((width && width < 120) || (height && height < 120)) continue;
    const normalized = normalizeImageUrl(src, base);
    if (normalized) return normalized;
  }
  return undefined;
}

/** Hämtar arrangörens sida och plockar ut den mest relevanta bilden. */
export async function resolveEventImage(
  target: string,
): Promise<{ image?: string; reason?: string }> {
  const url = normalizeTargetUrl(target);
  if (!url) return { reason: "URL:en är inte tillåten" };

  try {
    const response = await fetch(url.toString(), {
      redirect: "follow",
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; HanderApp/1.0)",
        accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return { reason: `arrangör svarade ${response.status}` };

    const buffer = await response.arrayBuffer();
    const html = new TextDecoder("utf-8").decode(buffer.slice(0, MAX_HTML_BYTES));
    const base = response.url || url.toString();

    const image =
      imagesFromJsonLd(html, base)[0] ?? imageFromMeta(html, base) ?? imageFromContent(html, base);
    return image ? { image } : { reason: "ingen bild hittades" };
  } catch {
    return { reason: "kunde inte hämta arrangörssidan" };
  }
}
