import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { normalizeTargetUrl, resolveEventImage } from "./src/lib/event-image";
import { resolveEventPrice } from "./src/lib/event-price";

/**
 * Cloudflare-funktionen /api/event-image (functions/api/event-image.ts) finns
 * inte i Vite-devservern. Utan den fick varje event en gradient i stället för
 * sin bild lokalt. Här körs exakt samma utläsning, med en liten cache så att
 * samma arrangörssida inte hämtas om för varje kort.
 */
function eventImageDevApi(): Plugin {
  const cache = new Map<string, string | null>();
  return {
    name: "hander-event-image-dev-api",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/event-image", (req, res) => {
        const requested = new URL(req.url ?? "", "http://localhost").searchParams.get("url");
        const target = requested ? normalizeTargetUrl(requested) : undefined;
        res.setHeader("content-type", "application/json; charset=utf-8");
        if (!target) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: "Ogiltig URL." }));
          return;
        }
        const key = target.toString();
        if (cache.has(key)) {
          res.end(JSON.stringify({ image: cache.get(key) ?? null }));
          return;
        }
        void resolveEventImage(key)
          .then((result) => {
            cache.set(key, result.image ?? null);
            res.end(
              JSON.stringify({
                image: result.image ?? null,
                ...(result.reason ? { reason: result.reason } : {}),
              }),
            );
          })
          .catch(() => {
            res.end(JSON.stringify({ image: null, reason: "kunde inte hämta arrangörssidan" }));
          });
      });
    },
  };
}

/**
 * Samma sak för /api/event-price: pris läses ur arrangörens sida i dev-läget,
 * så att korten visar rätt pris även innan Cloudflare-funktionen finns.
 */
function eventPriceDevApi(): Plugin {
  const cache = new Map<string, { price: number | null; free: boolean | null }>();
  return {
    name: "hander-event-price-dev-api",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/event-price", (req, res) => {
        const requested = new URL(req.url ?? "", "http://localhost").searchParams.get("url");
        const target = requested ? normalizeTargetUrl(requested) : undefined;
        res.setHeader("content-type", "application/json; charset=utf-8");
        if (!target) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: "Ogiltig URL." }));
          return;
        }
        const key = target.toString();
        const cached = cache.get(key);
        if (cached) {
          res.end(JSON.stringify(cached));
          return;
        }
        void resolveEventPrice(key)
          .then((result) => {
            const payload = { price: result.price, free: result.free };
            if (result.price !== null) cache.set(key, payload);
            res.end(JSON.stringify(payload));
          })
          .catch(() => {
            res.end(JSON.stringify({ price: null, free: null }));
          });
      });
    },
  };
}

export default defineConfig({
  plugins: [
    tanstackStart({
      server: { entry: "server" },
      // Sidorna byggs till färdig HTML vid bygget. Då får varje adress egen
      // titel, H1 och text direkt i svaret, även för robotar som inte kör
      // JavaScript. Övriga adresser (t.ex. eventsidor) renderas som förut.
      prerender: {
        enabled: true,
        crawlLinks: false,
      },
    }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
    eventImageDevApi(),
    eventPriceDevApi(),
  ],
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: false,
    allowedHosts: true,
  },
});
