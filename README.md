# Tagalong – Va Tagalong Idag?

En social app för att hitta events, fester och platser i Stockholm – på en karta
eller i lista – tillsammans med vänner.

## Teknik

- TanStack Start + TanStack Router (React 19)
- Tailwind CSS 4 + Vite 8
- Bun som pakethanterare (`bun.lock`)
- Live-data från Visit Stockholms publika event-API

## Kom igång

```bash
bun install
bun run dev
```

Dev-servern startar på `http://127.0.0.1:4173` (öppna `/karta` för eventkartan).

## Skript

| Kommando | Beskrivning |
| --- | --- |
| `bun run dev` | Starta utvecklingsserver |
| `bun run build` | Produktionsbygge |
| `bun run preview` | Förhandsgranska produktionsbygget |
| `bun run lint` | ESLint |
| `bun run format` | Prettier |

## Miljövariabler

Kopiera `.env.example` till `.env`. Lägg aldrig in riktiga API-nycklar i koden eller i
git – använd `.env` (gitignored).

| Variabel | Beskrivning |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase-projektets URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publik anon-nyckel (skyddas av RLS) |
| `VITE_APP_URL` | Appens publika bas-URL, används i inbjudnings- och bekräftelselänkar. Får inte vara `localhost` i produktion. |
| `VITE_SPONSOR_PRICE` | Sponsringspris i kronor (standard `99`) |
| `VITE_SPONSOR_SWISH` | Swish-nummer för sponsring (standard `0793045840`) |

## Supabase

Snabbaste vägen: klistra in **`supabase/APPLY-ALL.sql`** i SQL Editor och kör en gång.
Filen är alla migrationer i ordning, är idempotent och skriver ut kontrollfrågor på
slutet (förväntat: 8 tabeller, 7 funktioner, `sponsor_status` på `public_events`).

Har den körts halvvägs tidigare (t.ex. stoppat på ett fel), kör om **hela filen**
från början – inte bara resten. Den klarar också ett projekt där `public_events`
redan finns med den gamla kolumnen `sponsored`: flaggan flyttas över till
`sponsor_status` och kolumnen tas bort.

Alternativt, kör migrationerna i `supabase/migrations/` **i filnamnsordning**. De är
idempotenta (kan köras om) och skapar allt appen behöver:

1. `20260901144827_…sql` – `plans` + `plan_replies` (delade planer)
2. `20260930120000_auth_profiles.sql` – `profiles` med trigger som skapar en
   sökbar profil (namn + användarnamn) för varje nytt konto
3. `20261015090000_private_event_invites.sql` – `private_events` + RPC:er för
   inbjudningslänkar med token
4. `20261019090000_profiles_moderation_sponsorship.sql` – `username`,
   `is_moderator`, `follows`, `public_events` (status + sponsring) och RPC:erna
   `moderate_public_event` / `sponsor_public_event`
5. `20261020120000_event_interests_limits_delete.sql` – gästintressen, max 10
   deltagare, max 5 event per konto och `delete_event`
6. `20261022120000_visibility_views_sweden.sql` – inbjudnings-RPC:er med
   pgcrypto i `search_path`, tidsordning/Sverige-kontroller, vyn
   `visible_public_events` (3 h efter slut, annars 4 h efter start) och unika
   besökare i `event_views` + `record_event_view` / `event_view_counts`
7. `20261024130000_event_daily_creation_limit.sql` – max 5 event per konto och
   dag (Europe/Stockholm) i stället för 5 totalt

Saknas `public.profiles` får appen inga sökträffar på personer alls – det är det
vanligaste tecknet på att steg 2 inte har körts. Kontrollera med:

```sql
select table_name from information_schema.tables where table_schema = 'public';
```

`supabase/SETUP-NYTT-PROJEKT.sql` är den äldre engångsfilen för plans + enkel
profil (utan användarnamn/moderering) – använd migrationerna ovan i stället.

Under **Authentication → URL Configuration** i Supabase-dashboarden:

- **Site URL**: appens publika bas-URL, samma värde som `VITE_APP_URL`. Ett nytt
  projekt har `http://localhost:3000` här, och **det är den adressen varje
  mejllänk faller tillbaka på** när den adress koden ber om inte är tillåten.
- **Redirect URLs**: `<VITE_APP_URL>/auth/callback` (dit bekräftelsemejlet går och
  som sedan visar tack-sidan `/valkommen`) samt `<VITE_APP_URL>/valkommen`.
  För lokal utveckling även `http://127.0.0.1:4173/auth/callback` och
  `http://localhost:4173/auth/callback`.

### Bekräftelsemejlet ("localhost couldnt connect" + omärkt mejl)

Två symptom, samma orsak: projektets **Site URL** står kvar på
`http://localhost:3000`, och appens adress finns inte bland **Redirect URLs**.
Då skickar Supabase mejlet till Site URL i stället för till appen – på mobilen
blir det "localhost kunde inte ansluta" – och mejlet är Supabases gråa
standardmall, så det syns inte att det är vårt.

Ett kommando fixar båda. Skapa en token på
<https://supabase.com/dashboard/account/tokens> och kör:

```bash
SUPABASE_ACCESS_TOKEN=sbp_... bun run auth:setup --dry-run   # visa ändringarna
SUPABASE_ACCESS_TOKEN=sbp_... bun run auth:setup             # spara
```

`auth:setup` (`scripts/configure-supabase-auth.mjs`) sätter Site URL till appens
publika adress, lägger till `<adress>`, `<adress>/auth/callback`,
`<adress>/valkommen`, `<adress>/**`, `www`-varianten, `hander.pages.dev` med
förhandsvisningsdomäner på `pages.dev` samt `localhost:4173`/`127.0.0.1:4173` för
lokal utveckling. Den skriver också in ämnesraden *Bekräfta ditt konto på
Tagalong* och mallen i `supabase/email-templates/bekrafta-konto.html`.

Annan adress än standard (`https://tagalongwith.me`, som också är appens
kanoniska adress – projektref läses från `supabase/config.toml`):

```bash
SUPABASE_ACCESS_TOKEN=sbp_... bun run auth:setup --app-url https://tagalong.se
```

Samma sak går att göra för hand: **Authentication → URL Configuration** (Site URL
+ Redirect URLs) och **Authentication → Emails → Confirm signup** (klistra in
mallen).

För att mejlet ska komma från en egen avsändare i stället för Supabases
testavsändare – den når bara projektets egna medlemmar, två mejl i timmen –
sätter skriptet även SMTP. Med Gmail räcker ett app-lösenord; lägg det i en fil
så hamnar det aldrig i shell-historiken:

```bash
SUPABASE_ACCESS_TOKEN=sbp_... bun run auth:setup --dry-run \
  --smtp gmail --smtp-from du@gmail.com --smtp-pass-file ~/.secrets/gmail-app-losenord
SUPABASE_ACCESS_TOKEN=sbp_... bun run auth:setup \
  --smtp gmail --smtp-from du@gmail.com --smtp-pass-file ~/.secrets/gmail-app-losenord
```

`--smtp` känner igen `gmail`, `resend`, `outlook` och `brevo` och fyller då i host
och port; annars anger du `--smtp-host`/`--smtp-port` själv. `--smtp-user` är
användarnamnet hos leverantören (standard: samma som `--smtp-from`) och
avsändarnamnet blir *Tagalong* om du inte anger `--sender-name`. Lösenordet kan
ochå läsas från `SMTP_PASS`, men en fil är säkrare. Skriptet skriver aldrig ut
det – bara antal tecken.

Efter ändringen: skicka ett **nytt** mejl. Länkar som redan skickats behåller sin
gamla adress.

Koden skickar `emailRedirectTo: <VITE_APP_URL>/auth/callback` vid registrering,
så `VITE_APP_URL` måste vara appens riktiga publika adress – aldrig `localhost`.
Pekar `VITE_APP_URL` på localhost medan appen körs på en publik adress ignoreras
värdet och webbläsarens egen origin används i stället (se
`src/lib/app-url.ts`).

**Öppnar bekräftelsemejlet fortfarande `localhost`?** Då finns appens adress inte
med bland **Redirect URLs**, och Supabase använder **Site URL** i stället. Lägg
till adressen exakt som den står i webbläsaren (protokoll, domän och eventuell
port) och skicka ett **nytt** mejl – länkar som redan skickats behåller sin
`redirect_to`. Kontrollera också att Cloudflare Pages har `VITE_APP_URL` satt
för både Production och Preview, och bygg om efter ändringen eftersom
`VITE_`-variabler bakas in i klienten.

Moderatorrollen ligger i `public.moderators` och är pinnad på konto-id, inte på
användarnamn – den som registrerar "oliver" i efterhand får aldrig rollen.
Första körningen av migration 3 fångar de två konton som då heter `oliver` och
`william`. Kontrollera efteråt:

```sql
select p.username, p.is_moderator
from public.profiles p join public.moderators m on m.user_id = p.id;
```

Saknas någon av dem (t.ex. om kontot skapades efter migrationen) läggs id:t in
för hand – flaggan i `profiles` uppdateras automatiskt av en trigger:

```sql
insert into public.moderators (user_id)
select id from public.profiles where username = 'oliver'
on conflict (user_id) do nothing;
```

Sponsring har en egen status i databasen: `public_events.sponsor_status` är
`none` eller `sponsored` och sätts bara av RPC:n `sponsor_public_event` efter att
eventet godkänts.
