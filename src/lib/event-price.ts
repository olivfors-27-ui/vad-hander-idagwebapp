/**
 * Läser pris från arrangörens egen sida.
 *
 * Visit Stockholms API har inga prisfält alls (bara titel, beskrivning, plats,
 * tider och external_website_url). Utan detta skulle varje event bara visa
 * "Pris hos arrangören". Här letas priset upp på arrangörens sida: först
 * schema.org-data, sedan synlig text. Hittas "gratis" blir priset 0.
 *
 * Delas av Cloudflare-funktionen (functions/api/event-price.ts) och av
 * Vite-devservern, så att priset fungerar både lokalt och i produktion.
 */

import { normalizeTargetUrl } from "./event-image";

const FETCH_TIMEOUT_MS = 8000;
const MAX_HTML_BYTES = 1_500_000;

export type PriceLookup = { price: number | null; free: boolean | null; reason?: string };

// "fri entré", "fritt inträde", "gratis", "free entry" och liknande.
const FREE_PATTERN =
  /\b(gratis|fri entré|fri entre|fritt inträde|fritt intrade|ingen avgift|kostnadsfri|entréfri|free entry|free admission|free of charge|no charge|free)\b/i;

// "250 kr", "1 250 kr", "99,50 SEK", "120:-"
const MONEY_PATTERN = /(\d{1,3}(?:[ \u00a0]\d{3})+|\d{1,4})(?:[.,]\d{1,2})?\s*(?:kr\b|sek\b|:-)/i;

const toAmount = (raw: string): number | null => {
  const clean = raw.replace(/[ \u00a0]/g, "").replace(",", ".");
  const value = Number(clean);
  return Number.isFinite(value) && value >= 0 && value <= 100000 ? value : null;
};

/** schema.org-pris ur JSON-LD (offers.price / lowPrice / priceSpecification). */
function priceFromJsonLd(html: string): number | null {
  const scriptPattern =
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptPattern.exec(html)) !== null) {
    const payload = match[1];
    if (!payload) continue;
    const pricePattern = /"(?:price|lowPrice|minPrice)"\s*:\s*"?(\d+(?:[.,]\d{1,2})?)"?/gi;
    let priceMatch: RegExpExecArray | null;
    while ((priceMatch = pricePattern.exec(payload)) !== null) {
      const amount = priceMatch[1] ? toAmount(priceMatch[1]) : null;
      if (amount !== null) return amount;
    }
  }
  return null;
}

/** Produktpris i meta-taggar (används av en del biljettsystem). */
function priceFromMeta(html: string): number | null {
  const patterns = [
    /<meta[^>]+property=["']product:price:amount["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']product:price:amount["']/i,
    /<meta[^>]+itemprop=["']price["'][^>]+content=["']([^"']+)["']/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    const amount = match?.[1] ? toAmount(match[1]) : null;
    if (amount !== null) return amount;
  }
  return null;
}

const visibleText = (html: string): string =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#x27;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Hämtar arrangörens sida och letar pris. Fri entré blir price 0 och free true,
 * så att gränssnittet kan skriva "Gratis".
 */
export async function resolveEventPrice(target: string): Promise<PriceLookup> {
  const url = normalizeTargetUrl(target);
  if (!url) return { price: null, free: null, reason: "URL:en är inte tillåten" };

  try {
    const response = await fetch(url.toString(), {
      redirect: "follow",
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; HanderApp/1.0)",
        accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return { price: null, free: null, reason: `arrangör svarade ${response.status}` };

    const buffer = await response.arrayBuffer();
    const html = new TextDecoder("utf-8").decode(buffer.slice(0, MAX_HTML_BYTES));

    const structured = priceFromJsonLd(html) ?? priceFromMeta(html);
    const text = visibleText(html);
    const saysFree = FREE_PATTERN.test(text);

    if (structured !== null && structured > 0) return { price: structured, free: false };
    if (saysFree) return { price: 0, free: true };
    if (structured === 0) return { price: 0, free: true };

    const money = text.match(MONEY_PATTERN)?.[1];
    const amount = money ? toAmount(money) : null;
    if (amount !== null) return { price: amount, free: false };

    return { price: null, free: null, reason: "inget pris hittades" };
  } catch {
    return { price: null, free: null, reason: "kunde inte hämta arrangörssidan" };
  }
}
