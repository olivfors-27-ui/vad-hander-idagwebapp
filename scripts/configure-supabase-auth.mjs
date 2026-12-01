#!/usr/bin/env node
// Fixar de två vanligaste felen i registreringen:
//
//   1. "localhost couldnt connect" – bekräftelselänken pekar på localhost.
//      Orsak: Supabase använder projektets Site URL (nytt projekt:
//      http://localhost:3000) när adressen appen ber om inte står i listan
//      "Redirect URLs". Skriptet sätter Site URL till appens publika adress och
//      lägger till appens adresser i Redirect URLs.
//   2. Mejlet går inte att känna igen som vårt. Skriptet skriver in ämnesrad och
//      HTML-mall från supabase/email-templates/bekrafta-konto.html.
//
// Användning (token skapas på https://supabase.com/dashboard/account/tokens):
//
//   SUPABASE_ACCESS_TOKEN=sbp_... bun run auth:setup --dry-run   # visa bara
//   SUPABASE_ACCESS_TOKEN=sbp_... bun run auth:setup             # skriv
//
// Flaggor:
//   --dry-run                visa ändringarna utan att spara
//   --ref <projektref>       annars SUPABASE_PROJECT_REF eller supabase/config.toml
//   --app-url <url[,url]>    annars APP_URL, annars https://hander.pages.dev
//   --sender-name <namn>     avsändarnamn (kräver egen SMTP i Supabase)

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const API = "https://api.supabase.com/v1";
const TEMPLATE = path.join(ROOT, "supabase/email-templates/bekrafta-konto.html");
const SUBJECT = "Bekräfta ditt konto på Tagalong";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const dryRun = flag("dry-run");
const token = process.env["SUPABASE_ACCESS_TOKEN"];

const fail = (message) => {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
};

async function projectRef() {
  const explicit = value("ref") ?? process.env["SUPABASE_PROJECT_REF"];
  if (explicit) return explicit.trim().replace(/^https?:\/\//, "").split(".")[0];
  try {
    const config = await readFile(path.join(ROOT, "supabase/config.toml"), "utf8");
    const match = config.match(/project_id\s*=\s*"([^"]+)"/);
    if (match) return match[1];
  } catch {
    /* ingen config.toml */
  }
  return fail("Hittar ingen projektref. Kör med --ref <projektref> eller sätt SUPABASE_PROJECT_REF.");
}

const trimOrigin = (url) => url.trim().replace(/\/+$/, "");

function appOrigins() {
  const raw = value("app-url") ?? process.env["APP_URL"] ?? "https://hander.pages.dev";
  const list = raw
    .split(",")
    .map(trimOrigin)
    .filter(Boolean);
  if (list.length === 0) fail("--app-url är tomt.");
  return list;
}

// Sidor som mejllänken och inloggningen kan landa på.
const PATHS = ["/auth/callback", "/valkommen"];

// Adresser för lokal utveckling (dev-servern kör på 4173, 3000 är Supabases standard).
const DEV_ORIGINS = ["http://localhost:4173", "http://127.0.0.1:4173", "http://localhost:3000"];

function entriesFor(origin) {
  const entries = [origin, ...PATHS.map((p) => origin + p), `${origin}/**`];
  // Cloudflare Pages ger varje förhandsvisningsbygge en egen subdomän.
  if (origin.endsWith(".pages.dev")) {
    entries.push(`${origin.replace("://", "://*.")}/**`);
  }
  return entries;
}

function buildAllowList(current, origins) {
  const existing = String(current ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  const wanted = [...origins, ...DEV_ORIGINS].flatMap(entriesFor);
  const seen = new Set();
  const merged = [];
  for (const entry of [...existing, ...wanted]) {
    const key = entry.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(entry);
  }
  return merged;
}

async function api(ref, method, body) {
  const res = await fetch(`${API}/projects/${ref}/config/auth`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const detail = data?.message ?? data?.error ?? text ?? "";
    if (res.status === 401) {
      fail(
        `Token avvisades (HTTP 401). Kopiera hela token från ` +
          `https://supabase.com/dashboard/account/tokens – "sbp_..." i exemplet är en platshållare. ${detail}`,
      );
    }
    if (res.status === 403) {
      fail(
        `Token får läsa men inte skriva (HTTP 403). --dry-run fungerar med en read-only-token, men för ` +
          `att spara krävs en token med scopen auth:write (behörigheterna auth_config_write och ` +
          `project_admin_write), eller samma ändringar för hand i dashboarden (se README). ${detail}`,
      );
    }
    fail(`Supabase svarade HTTP ${res.status}: ${detail || "(inget felmeddelande)"}`);
  }
  return data;
}

async function main() {
  if (!token) {
    fail(
      "SUPABASE_ACCESS_TOKEN saknas.\n" +
        "  1. Skapa en token: https://supabase.com/dashboard/account/tokens\n" +
        "  2. Kör: SUPABASE_ACCESS_TOKEN=sbp_... bun run auth:setup --dry-run",
    );
  }

  const ref = await projectRef();
  const origins = appOrigins();
  const template = await readFile(TEMPLATE, "utf8").catch(() =>
    fail(`Hittar inte mallen ${path.relative(ROOT, TEMPLATE)}.`),
  );

  console.log(`Projekt:      ${ref}`);
  console.log(`App-adresser: ${origins.join(", ")}`);
  console.log(`Mall:         ${path.relative(ROOT, TEMPLATE)} (${template.length} tecken)`);

  const current = await api(ref, "GET");
  const allowList = buildAllowList(current["uri_allow_list"], origins);

  const body = {
    site_url: origins[0],
    uri_allow_list: allowList.join(","),
    mailer_subjects_confirmation: SUBJECT,
    mailer_templates_confirmation_content: template,
  };

  const senderName = value("sender-name");
  if (senderName) body["smtp_sender_name"] = senderName;

  console.log("\nÄndringar:");
  console.log(`  Site URL:       ${current["site_url"] ?? "(saknas)"}  →  ${body.site_url}`);
  console.log(`  Redirect URLs:  ${allowList.length} st`);
  for (const entry of allowList) console.log(`                  • ${entry}`);
  console.log(`  Ämnesrad:       ${current["mailer_subjects_confirmation"] ?? "(standard)"}  →  ${SUBJECT}`);
  console.log(`  Mall:           ${current["mailer_templates_confirmation_content"] ? "ersätts" : "läggs till"}`);
  if (senderName) console.log(`  Avsändarnamn:   ${senderName}`);

  if (dryRun) {
    console.log("\n(dry-run – inget sparades)\n");
    return;
  }

  const updated = await api(ref, "PATCH", body);
  console.log("\n✔ Klart. Verifierat i Supabase:");
  console.log(`  Site URL: ${updated["site_url"]}`);
  console.log(`  Redirect URLs: ${updated["uri_allow_list"]}`);
  console.log(`  Ämnesrad: ${updated["mailer_subjects_confirmation"]}`);
  console.log(
    "\nSkicka ett nytt bekräftelsemejl (gamla länkar behåller sin adress) och öppna det på mobilen.\n",
  );
}

main().catch((error) => fail(error?.stack ?? String(error)));
