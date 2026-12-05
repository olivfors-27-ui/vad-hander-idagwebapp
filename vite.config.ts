import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { normalizeTargetUrl, resolveEventImage } from "./src/lib/event-image";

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

export default defineConfig({
  plugins: [
    tanstackStart({
      server: { entry: "server" },
      spa: {
        enabled: true,
        prerender: { outputPath: "/index.html" },
      },
    }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
    eventImageDevApi(),
  ],
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: false,
    allowedHosts: true,
  },
});
