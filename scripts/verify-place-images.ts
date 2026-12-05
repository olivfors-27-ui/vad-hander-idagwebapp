/**
 * Kontrollerar att varje bild i bildcacharna svarar med en riktig bild
 * (image/*) och skriver bort de som är blockerade eller trasiga, så att ingen
 * plats visar en tom yta. Kör om efter varje bildhämtning:
 *
 *   bun run verify:images
 *
 * Först HEAD, sedan en liten GET (Range) – en del servrar nekar HEAD men
 * levererar bilden ändå.
 */
import {
  readSiteCache,
  readWikiCache,
  writeSiteCache,
  writeWikiCache,
  writeCuratedImages,
  type SiteCache,
  type WikiCache,
} from "./write-curated-images";

const USER_AGENT = "HanderApp/1.0 (Stockholm event map)";
const TIMEOUT_MS = 12000;
const CONCURRENCY = 10;

/** Sant när URL:en svarar 200 med en bild. */
const servesImage = async (url: string): Promise<boolean> => {
  for (const method of ["HEAD", "GET"] as const) {
    try {
      const response = await fetch(url, {
        method,
        headers: {
          "user-agent": USER_AGENT,
          accept: "image/*,*/*;q=0.8",
          ...(method === "GET" ? { range: "bytes=0-2047" } : {}),
        },
        redirect: "follow",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const type = (response.headers.get("content-type") ?? "").toLowerCase();
      if (response.ok && type.startsWith("image/")) return true;
      // Svarade den med HTML eller ett fel går vi vidare till GET.
    } catch {
      // Nätverksfel eller timeout – prova GET innan vi dömer ut länken.
    }
  }
  return false;
};

const check = async <T>(
  entries: [string, T][],
  urlOf: (entry: T) => string,
): Promise<{ kept: [string, T][]; broken: [string, string][] }> => {
  const queue = [...entries];
  const broken: [string, string][] = [];
  const worker = async (): Promise<void> => {
    for (;;) {
      const entry = queue.shift();
      if (!entry) return;
      const url = urlOf(entry[1]);
      if (!(await servesImage(url))) broken.push([entry[0], url]);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const brokenNames = new Set(broken.map(([name]) => name));
  return { kept: entries.filter(([name]) => !brokenNames.has(name)), broken };
};

const sortKeys = <T>(input: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(input).sort(([a], [b]) => a.localeCompare(b, "sv")));

const site: SiteCache = readSiteCache();
const wiki: WikiCache = readWikiCache();
const siteEntries = Object.entries(site);
const wikiEntries = Object.entries(wiki);

console.log(`Kontrollerar ${siteEntries.length} sajtbilder och ${wikiEntries.length} Wikimediasbilder.`);

const siteResult = await check(siteEntries, (url) => url);
const wikiResult = await check(wikiEntries, (entry) => entry.src);

writeSiteCache(sortKeys(Object.fromEntries(siteResult.kept)));
writeWikiCache(sortKeys(Object.fromEntries(wikiResult.kept)));
writeCuratedImages();

const total = siteEntries.length + wikiEntries.length;
const dropped = siteResult.broken.length + wikiResult.broken.length;
console.log(`Kontrollerade ${total} bildlänkar.`);
console.log(`Föll bort: ${dropped} (egen sajt ${siteResult.broken.length}, Wikimedia ${wikiResult.broken.length})`);
console.log(`Kvar: ${siteResult.kept.length} + ${wikiResult.kept.length} = ${siteResult.kept.length + wikiResult.kept.length}`);
for (const [name, url] of [...siteResult.broken, ...wikiResult.broken].sort(([a], [b]) => a.localeCompare(b, "sv"))) {
  console.log(`  - ${name} → ${url.slice(0, 80)}`);
}
