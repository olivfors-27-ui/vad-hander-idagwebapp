/**
 * Skriver src/lib/curated-images.ts av de två bildcacharna:
 *
 *   scripts/place-images.json       og:image från platsens egen sajt
 *   scripts/place-wiki-images.json  reservbild från Wikimedia (med licens)
 *
 * Modulen är den enda appen läser, så alla skript som ändrar cachen måste
 * anropa writeCuratedImages() efteråt.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const SITE_CACHE_PATH = "scripts/place-images.json";
export const WIKI_CACHE_PATH = "scripts/place-wiki-images.json";
const OUT_PATH = "src/lib/curated-images.ts";

/** Bild från platsens egen sajt (bara adressen). */
export type SiteCache = Record<string, string>;

/** Bild från Wikipedia/Wikimedia – licensen måste följa med. */
export type WikiEntry = {
  src: string;
  /** Filens beskrivningssida där licensen står. */
  page: string;
  /** Fotograf eller upphovsperson. */
  credit: string;
  /** Kort licensnamn, t.ex. "CC BY-SA 4.0". */
  license: string;
  /** Artikelbilden kommer från, för felsökning. */
  source?: string;
};
export type WikiCache = Record<string, WikiEntry>;

const readJson = <T>(path: string, fallback: T): T => {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return fallback;
  }
};

export const readSiteCache = (): SiteCache => readJson<SiteCache>(SITE_CACHE_PATH, {});
export const readWikiCache = (): WikiCache => readJson<WikiCache>(WIKI_CACHE_PATH, {});

export const writeSiteCache = (cache: SiteCache) => {
  writeFileSync(SITE_CACHE_PATH, `${JSON.stringify(sortKeys(cache), null, 2)}\n`);
};

export const writeWikiCache = (cache: WikiCache) => {
  writeFileSync(WIKI_CACHE_PATH, `${JSON.stringify(sortKeys(cache), null, 2)}\n`);
};

const sortKeys = <T>(input: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(input).sort(([a], [b]) => a.localeCompare(b, "sv")));

/** Slår ihop cacharna (egen sajt vinner) och skriver appens modul. */
export const writeCuratedImages = (): { site: number; wiki: number } => {
  const site = readSiteCache();
  const wiki = readWikiCache();
  const merged: Record<string, { src: string; page?: string; credit?: string; license?: string }> =
    {};
  for (const [name, entry] of Object.entries(sortKeys(wiki))) {
    // Bara fälten appen visar – källspåret stannar i cachen.
    merged[name] = {
      src: entry.src,
      page: entry.page,
      credit: entry.credit,
      license: entry.license,
    };
  }
  for (const [name, src] of Object.entries(sortKeys(site))) merged[name] = { src };
  writeFileSync(
    OUT_PATH,
    `/**
 * Förhandsbilder per fast plats, genererad av scripts/write-curated-images.ts.
 * Bilder från Wikimedia bär fotograf och licens – de måste visas tillsammans
 * med bilden. Platser som saknas här ritas med sin kategorifärg.
 */
import type { PlacePhoto } from "./hander-data";

export const CURATED_IMAGES: Record<string, PlacePhoto> = ${JSON.stringify(sortKeys(merged), null, 2)};
`,
  );
  return { site: Object.keys(site).length, wiki: Object.keys(wiki).length };
};
