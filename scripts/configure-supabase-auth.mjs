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
//   --app-url <url[,url]>    annars APP_URL, annars https://tagalongwith.me
//   --sender-name <namn>     avsändarnamn, standard "Tagalong" när SMTP sätts
//
// Egen SMTP (så mejlet inte kommer från Supabases testavsändare):
//
//   --smtp <gmail|resend|outlook|brevo>   fyller host och port automatiskt
//   --smtp-from <adress>            avsändaradressen (smtp_admin_email)
//   --smtp-user <användare>         standard: samma som --smtp-from
//   --smtp-host <host>              om leverantören inte finns som förval
//   --smtp-port <port>              standard 465
//   --smtp-pass-file <fil>          fil med lösenordet/app-lösenordet (rekommenderas)
//
//   SUPABASE_ACCESS_TOKEN=sbp_... bun run auth:setup --smtp gmail \
//     --smtp-from du@gmail.com --smtp-pass-file ~/.secrets/gmail-app-losenord
//
// Lösenordet kan också sättas i SMTP_PASS, men en fil är säkrare: --smtp-pass
// hamnar i shell-historiken och skrivs aldrig ut av skriptet.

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
// Tål både "sbp_..." och en hel rad kopierad rakt ur .env ("SUPABASE_ACCESS_TOKEN=sbp_...").
const token = (process.env["SUPABASE_ACCESS_TOKEN"] ?? "")
  .trim()
  .replace(/^SUPABASE_ACCESS_TOKEN\s*=\s*/i, "")
  .replace(/^["']([\s\S]*)["']$/, "$1")
  .trim();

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
  const raw = value("app-url") ?? process.env["APP_URL"] ?? "https://tagalongwith.me";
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

// Cloudflare Pages-adressen projektet också svarar på – den ska fortsätta fungera
// även om appens kanoniska adress är en egen domän.
const PLATFORM_ORIGINS = ["https://hander.pages.dev"];

// Host och port för de vanligaste leverantörerna.
const SMTP_PRESETS = {
  gmail: { host: "smtp.gmail.com", port: 465, hint: "Gmail kräver app-lösenord (16 tecken), inte kontolösenordet." },
  resend: { host: "smtp.resend.com", port: 465, hint: "Resend: användarnamn är ordet \"resend\" och lösenordet är API-nyckeln (re_...)." },
  outlook: { host: "smtp-mail.outlook.com", port: 587 },
  brevo: {
    host: "smtp-relay.brevo.com",
    port: 465,
    hint: 'Brevo: användarnamnet är SMTP-login från Settings → SMTP & API, lösenordet är en SMTP key (inte API-nyckeln).',
  },
};

async function smtpPassword() {
  const file = value("smtp-pass-file");
  if (file) {
    const resolved = path.resolve(file.replace(/^~(?=\/)/, process.env["HOME"] ?? "~"));
    return readFile(resolved, "utf8")
      .then((text) => text.trim())
      .catch(() => fail(`Kan inte läsa lösenordsfilen ${file}.`));
  }
  return (process.env["SMTP_PASS"] ?? value("smtp-pass") ?? "").trim();
}

// Läser SMTP-flaggorna. Returnerar null om ingen SMTP-flagga användes.
async function smtpConfig() {
  const presetName = value("smtp");
  const from = (value("smtp-from") ?? process.env["SMTP_FROM"] ?? "").trim();
  const hostArg = value("smtp-host");
  const portArg = value("smtp-port");
  const user = (value("smtp-user") ?? process.env["SMTP_USER"] ?? from).trim();
  const wantsSmtp =
    Boolean(presetName || from || hostArg || portArg) ||
    Boolean(value("smtp-pass-file") ?? value("smtp-pass") ?? process.env["SMTP_PASS"]);
  if (!wantsSmtp) return null;

  const preset = presetName ? SMTP_PRESETS[presetName] : undefined;
  if (presetName && !preset) {
    fail(`Okänt --smtp-värde \"${presetName}\". Använd gmail, resend eller outlook, eller sätt --smtp-host/--smtp-port.`);
  }

  if (!from) fail("--smtp-from saknas: avsändarens mejladress, t.ex. --smtp-from du@gmail.com");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(from)) fail(`\"${from}\" ser inte ut som en mejladress (--smtp-from).`);

  const host = hostArg ?? preset?.host;
  if (!host) fail("--smtp-host saknas. Använd --smtp gmail|resend|outlook eller ange --smtp-host själv.");

  const port = Number(portArg ?? preset?.port ?? 465);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) fail("--smtp-port måste vara ett portnummer, t.ex. 465.");

  if (!user) fail("--smtp-user saknas (användarnamnet hos leverantören).");

  const pass = await smtpPassword();
  if (!pass) {
    fail(
      "SMTP-lösenord saknas. Lägg det i en fil och kör --smtp-pass-file <fil> (eller sätt SMTP_PASS).\n" +
        "  Undvik --smtp-pass: det hamnar i shell-historiken.",
    );
  }
  if (preset?.hint && (presetName !== "gmail" || pass.length !== 16)) console.log(`ℹ ${preset.hint}`);
  if (presetName === "resend" && user !== "resend") console.log('ℹ Resend: --smtp-user ska vara ordet "resend".');

  return { from, host, port, user, pass };
}

function entriesFor(origin) {
  const entries = [origin, ...PATHS.map((p) => origin + p), `${origin}/**`];
  // Cloudflare Pages ger varje förhandsvisningsbygge en egen subdomän.
  if (origin.endsWith(".pages.dev")) {
    entries.push(`${origin.replace("://", "://*.")}/**`);
  }
  // Egen domän: www-varianten ska också gå att landa på.
  const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)/.test(origin);
  if (!origin.endsWith(".pages.dev") && !isLocal && !origin.includes("://www.")) {
    const www = origin.replace("://", "://www.");
    entries.push(www, `${www}/**`);
  }
  return entries;
}

function buildAllowList(current, origins) {
  const existing = String(current ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  const wanted = [...origins, ...PLATFORM_ORIGINS, ...DEV_ORIGINS].flatMap(entriesFor);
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
        `Supabase nekade behörighet (HTTP 403). Antingen är token read-only, eller så är kontot som ` +
          `token tillhör inte Owner/Admin i projektets organisation – Management API kräver det för ` +
          `auth-konfigurationen. Skapa token med ett Owner/Admin-konto, eller gör samma ändringar för ` +
          `hand i dashboarden (se README). ${detail}`,
      );
    }
    fail(`Supabase svarade HTTP ${res.status}: ${detail || "(inget felmeddelande)"}`);
  }
  return data;
}

async function main() {
  // SMTP-flaggorna valideras först, så att rena skrivfel syns även utan token.
  const smtp = await smtpConfig();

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

  const senderName = value("sender-name") ?? (smtp ? "Tagalong" : undefined);
  const body = {
    site_url: origins[0],
    uri_allow_list: allowList.join(","),
    mailer_subjects_confirmation: SUBJECT,
    mailer_templates_confirmation_content: template,
  };

  if (senderName) body["smtp_sender_name"] = senderName;
  if (smtp) {
    body["smtp_admin_email"] = smtp.from;
    body["smtp_host"] = smtp.host;
    body["smtp_port"] = String(smtp.port);
    body["smtp_user"] = smtp.user;
    body["smtp_pass"] = smtp.pass;
  }

  console.log("\nÄndringar:");
  console.log(`  Site URL:       ${current["site_url"] ?? "(saknas)"}  →  ${body.site_url}`);
  console.log(`  Redirect URLs:  ${allowList.length} st`);
  for (const entry of allowList) console.log(`                  • ${entry}`);
  console.log(`  Ämnesrad:       ${current["mailer_subjects_confirmation"] ?? "(standard)"}  →  ${SUBJECT}`);
  console.log(`  Mall:           ${current["mailer_templates_confirmation_content"] ? "ersätts" : "läggs till"}`);
  if (senderName) console.log(`  Avsändarnamn:   ${senderName}`);
  if (smtp) {
    console.log(`  SMTP:           ${smtp.host}:${smtp.port}`);
    console.log(`                  användare ${smtp.user}, avsändare ${smtp.from}`);
    console.log(`                  lösenord ${"•".repeat(Math.min(smtp.pass.length, 12))} (${smtp.pass.length} tecken)`);
  } else {
    console.log("  SMTP:           (lämnas orört – Supabases testavsändare)");
  }

  if (dryRun) {
    console.log("\n(dry-run – inget sparades)\n");
    return;
  }

  const updated = await api(ref, "PATCH", body);
  console.log("\n✔ Klart. Verifierat i Supabase:");
  console.log(`  Site URL: ${updated["site_url"]}`);
  console.log(`  Redirect URLs: ${updated["uri_allow_list"]}`);
  console.log(`  Ämnesrad: ${updated["mailer_subjects_confirmation"]}`);
  if (updated["smtp_host"]) {
    console.log(
      `  SMTP: ${updated["smtp_host"]}:${updated["smtp_port"]} (avsändare ${updated["smtp_admin_email"]})`,
    );
  }
  console.log(
    "\nSkicka ett nytt bekräftelsemejl (gamla länkar behåller sin adress) och öppna det på mobilen.\n",
  );
}

main().catch((error) => fail(error?.stack ?? String(error)));
