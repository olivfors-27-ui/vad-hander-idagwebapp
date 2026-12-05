/**
 * Reservbilder från Wikipedia/Wikimedia Commons för de platser som saknar foto
 * på sin egen sajt.
 *
 *   bun run images:wiki
 *
 * Bara fritt licensierade bilder släpps igenom (CC0, public domain, CC BY och
 * CC BY-SA). Fotograf, licens och länk till filens beskrivningssida sparas
 * tillsammans med bilden, så att den kan visas lagligt i appen. Bilder som är
 * icke-fria, saknar licens eller är logotyper hoppas över.
 *
 * Svaren cachas i scripts/place-wiki-images.json – en omkörning går bara på
 * platser som ännu inte fått en reservbild.
 */
import { CURATED_PLACES } from "../src/lib/curated-places";
import { CURATED_VENUES } from "../src/lib/event-source";
import type { PlaceType } from "../src/lib/hander-data";
import {
  readSiteCache,
  readWikiCache,
  writeWikiCache,
  writeCuratedImages,
  type WikiEntry,
} from "./write-curated-images";

/** Wikimedia kräver en beskrivande user agent. */
const USER_AGENT = "HanderApp/1.0 (Stockholm event map; https://tagalongwithhere.me)";
const TIMEOUT_MS = 12000;
const CONCURRENCY = 3;
const THUMB_WIDTH = 1200;
const LANGS = ["sv", "en"] as const;

/** Licenser som får användas så länge upphovspersonen anges. */
const ALLOWED_LICENSE = /^(cc0|cc by|cc-by|public domain|pdm|attribution|pd)/i;
const FORBIDDEN_LICENSE = /(non[- ]?free|fair use|fair-use|all rights reserved|copyright only)/i;

const stripHtml = (value: string): string =>
  value
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const normalize = (value: string): string =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const api = async (host: string, params: Record<string, string>): Promise<unknown | null> => {
  const url = new URL(`https://${host}/w/api.php`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("format", "json");
  url.searchParams.set("origin", "*");
  try {
    const response = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
};

type SearchHit = { title: string };

/** Hittar en artikel vars titel motsvarar platsnamnet (helst exakt). */
const findArticle = async (lang: string, name: string): Promise<string | null> => {
  const data = (await api(`${lang}.wikipedia.org`, {
    action: "query",
    list: "search",
    srsearch: name,
    srnamespace: "0",
    srlimit: "5",
  })) as { query?: { search?: SearchHit[] } } | null;
  const hits = data?.query?.search ?? [];
  const wanted = normalize(name);
  const exact = hits.find((hit) => normalize(hit.title) === wanted);
  if (exact) return exact.title;
  // Nära träffar godtas bara när namnet är en del av titeln ("Skansen" → "Skansen").
  const partial = hits.find((hit) => normalize(hit.title).startsWith(`${wanted} `));
  return partial?.title ?? null;
};

type PageImageResponse = {
  query?: {
    pages?: Record<string, { title?: string; pageimage?: string; thumbnail?: { source?: string } }>;
  };
};

type CommonsResponse = {
  query?: {
    pages?: Record<
      string,
      {
        title?: string;
        imageinfo?: {
          descriptionurl?: string;
          thumburl?: string;
          url?: string;
          extmetadata?: Record<string, { value?: string }>;
        }[];
      }
    >;
  };
};

/** Hämtar bild + licens för en artikel, eller null om den inte får användas. */
const resolveImage = async (lang: string, title: string): Promise<WikiEntry | null> => {
  const page = (await api(`${lang}.wikipedia.org`, {
    action: "query",
    titles: title,
    prop: "pageimages",
    piprop: "name|thumbnail",
    pithumbsize: String(THUMB_WIDTH),
    redirects: "1",
  })) as PageImageResponse | null;
  const pages = Object.values(page?.query?.pages ?? {});
  const file = pages.find((entry) => entry.pageimage)?.pageimage;
  if (!file) return null;

  const commons = (await api("commons.wikimedia.org", {
    action: "query",
    titles: `File:${file}`,
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: String(THUMB_WIDTH),
  })) as CommonsResponse | null;
  const info = Object.values(commons?.query?.pages ?? {})[0]?.imageinfo?.[0];
  if (!info) return null;

  const meta = info.extmetadata ?? {};
  const license = stripHtml(meta["LicenseShortName"]?.value ?? "");
  const creditRaw = stripHtml(meta["Artist"]?.value ?? meta["Credit"]?.value ?? "");
  const pageUrl = info.descriptionurl ?? "";
  const src = info.thumburl ?? info.url ?? "";
  if (!src || !pageUrl) return null;
  // Icke-fria bilder får inte användas alls; fria kräver att vi kan ange vem.
  if (!license || FORBIDDEN_LICENSE.test(license) || !ALLOWED_LICENSE.test(license)) return null;

  return {
    src,
    page: pageUrl,
    credit: creditRaw.slice(0, 90) || "Wikimedia Commons",
    license,
    source: `${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
  };
};

type GeoHit = { title: string; dist: number };

/** Platstyper där en bild från närområdet faktiskt föreställer platsen. */
const NEARBY_TYPES = new Set<PlaceType>(["utsikt", "park", "bad", "gomd", "sevardhet", "museum"]);

/** Bilder som är kartor, logotyper eller skyltar säger inget om platsen. */
const BAD_FILE = /(logo|logotyp|map|karta|diagram|vapen|coat of arms|skylt|sign|symbol|icon)/i;

const COMMONS_NEARBY_RADIUS = 80;
const COMMONS_NEARBY_ACCEPT = 45;

/** Närmaste Commons-fotot på platsen själv, när artikeln saknas. */
const resolveNearby = async (name: string, geo: { lat: number; lng: number }): Promise<WikiEntry | null> => {
  const data = (await api("commons.wikimedia.org", {
    action: "query",
    list: "geosearch",
    gscoord: `${geo.lat}|${geo.lng}`,
    gsradius: String(COMMONS_NEARBY_RADIUS),
    gsnamespace: "6",
    gslimit: "20",
  })) as { query?: { geosearch?: GeoHit[] } } | null;
  const hits = (data?.query?.geosearch ?? []).filter((hit) => !BAD_FILE.test(hit.title));
  if (hits.length === 0) return null;

  // Helst en fil vars namn innehåller något av platsnamnets ord, annars det
  // foto som ligger närmast – men aldrig längre bort än ett kvarter.
  const words = normalize(name)
    .split(" ")
    .filter((word) => word.length > 3);
  const named = hits.find((hit) => words.some((word) => normalize(hit.title).includes(word)));
  const chosen = named ?? hits.sort((a, b) => a.dist - b.dist)[0];
  if (!chosen || (!named && chosen.dist > COMMONS_NEARBY_ACCEPT)) return null;

  const file = chosen.title.replace(/^File:/, "");
  const commons = (await api("commons.wikimedia.org", {
    action: "query",
    titles: `File:${file}`,
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: String(THUMB_WIDTH),
  })) as CommonsResponse | null;
  const info = Object.values(commons?.query?.pages ?? {})[0]?.imageinfo?.[0];
  if (!info) return null;

  const meta = info.extmetadata ?? {};
  const license = stripHtml(meta["LicenseShortName"]?.value ?? "");
  const creditRaw = stripHtml(meta["Artist"]?.value ?? meta["Credit"]?.value ?? "");
  const pageUrl = info.descriptionurl ?? "";
  const src = info.thumburl ?? info.url ?? "";
  if (!src || !pageUrl) return null;
  if (!license || FORBIDDEN_LICENSE.test(license) || !ALLOWED_LICENSE.test(license)) return null;

  return {
    src,
    page: pageUrl,
    credit: creditRaw.slice(0, 90) || "Wikimedia Commons",
    license,
    source: `commons.wikimedia.org (${Math.round(chosen.dist)} m)`,
  };
};

const PLACE_BY_NAME = new Map(CURATED_PLACES.map((place) => [place.name, place] as const));

const resolvePlace = async (name: string): Promise<WikiEntry | null> => {
  for (const lang of LANGS) {
    const title = await findArticle(lang, name);
    if (!title) continue;
    const entry = await resolveImage(lang, title);
    if (entry) return entry;
  }
  // Ingen artikel: ta närmaste fria foto på platsen, om typen är sådan att
  // bilden verkligen visar stället.
  const place = PLACE_BY_NAME.get(name);
  if (place?.lat !== undefined && place.lng !== undefined && NEARBY_TYPES.has(place.type)) {
    return resolveNearby(name, { lat: place.lat, lng: place.lng });
  }
  return null;
};

const site = readSiteCache();
const cache = readWikiCache();
const pending = CURATED_VENUES.filter((venue) => !site[venue.name] && !cache[venue.name]);

console.log(
  `${CURATED_VENUES.length} platser, ${Object.keys(site).length} har eget foto, ${pending.length} söker reservbild.`,
);

let done = 0;
let found = 0;
const queue = [...pending];

const worker = async (): Promise<void> => {
  for (;;) {
    const venue = queue.shift();
    if (!venue) return;
    const entry = await resolvePlace(venue.name);
    if (entry) {
      cache[venue.name] = entry;
      found++;
    }
    done++;
    if (done % 20 === 0) {
      console.log(`  ${done} sökta, ${found} nya reservbilder`);
      writeWikiCache(cache);
    }
  }
};

await Promise.all(Array.from({ length: CONCURRENCY }, worker));

writeWikiCache(cache);
const counts = writeCuratedImages();
console.log(
  `Klart: ${found} nya reservbilder. Egen sajt: ${counts.site}, Wikimedia: ${counts.wiki}.`,
);
