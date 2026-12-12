// När ett event slutar synas i appen.
//
// Samma regel finns i databasen (public.event_visible_until + vyn
// visible_public_events): 3 timmar efter sluttiden, eller 4 timmar efter
// starttiden när sluttid saknas. Tiderna tolkas som svensk tid
// (Europe/Stockholm), oavsett var enheten står.

import type { EventItem } from "./hander-data";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;

/** Offset (ms) för Europe/Stockholm vid en viss UTC-tid. Tar hänsyn till sommartid. */
function stockholmOffsetMs(utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Stockholm",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const value = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour") % 24,
    value("minute"),
    value("second"),
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Svensk wall-clock-tid (datum + HH:MM) som UTC-ms. */
function stockholmToUtc(date: string, time: string): number | null {
  const d = DATE_RE.exec(date.trim());
  const t = TIME_RE.exec(time.trim());
  if (!d || !t) return null;
  const wall = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  // Två pass räcker för att hamna rätt även vid skiftet till/från sommartid.
  let guess = wall;
  for (let i = 0; i < 2; i++) guess = wall - stockholmOffsetMs(guess);
  return guess;
}

/**
 * När eventet ska sluta visas. Null = okänt datum/tid, då döljs inget.
 */
export function eventVisibleUntil(e: Pick<EventItem, "date" | "start" | "end">): number | null {
  const start = stockholmToUtc(e.date, e.start);
  if (start === null) {
    // Heldag eller okänd tid: eventet gäller hela dagen och ska försvinna efter
    // den – inte ligga kvar för alltid bara för att starttiden saknas.
    const dayEnd = stockholmToUtc(e.date, "23:59");
    return dayEnd === null ? null : dayEnd + 3 * 60 * 60 * 1000;
  }
  const end = e.end?.trim() ? stockholmToUtc(e.date, e.end) : null;
  if (end === null) return start + 4 * 60 * 60 * 1000;
  const endMs = end < start ? end + 24 * 60 * 60 * 1000 : end;
  return endMs + 3 * 60 * 60 * 1000;
}

/** Hur långt framåt i tiden appen visar event. */
export const MAX_LOOKAHEAD_DAYS = 31;

/** Sista datum som får visas, som YYYY-MM-DD, räknat från dagens datum. */
export function latestVisibleDate(now = new Date()): string {
  const limit = new Date(now.getTime());
  limit.setDate(limit.getDate() + MAX_LOOKAHEAD_DAYS);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${limit.getFullYear()}-${pad(limit.getMonth() + 1)}-${pad(limit.getDate())}`;
}

/** Är eventets datum inom visningsfönstret (max en månad framåt)? */
export function isWithinLookahead(date: string, now = new Date()): boolean {
  if (!date) return false;
  return date <= latestVisibleDate(now);
}

export const ALL_DAY_TIME = "Hela dagen";

/** Datum i klartext, t.ex. "12 december". Används i titlar och beskrivningar. */
export function longDateLabel(date: string): string {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)) return date;
  return new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "long" }).format(
    new Date(`${date}T12:00:00`),
  );
}

/**
 * Tiden som skrivs ut i listor och kort. Källans egen tid används när den
 * finns; saknas den skrivs "Hela dagen" ut i stället för en påhittad tid.
 */
export function eventTimeLabel(e: Pick<EventItem, "start" | "end">): string {
  const start = e.start?.trim() ?? "";
  if (!start || start === ALL_DAY_TIME) return ALL_DAY_TIME;
  const end = e.end?.trim() ?? "";
  return end ? `${start}–${end}` : start;
}

/** Kort etikett för trånga rader, t.ex. tidskolumnen i sökresultatet. */
export function eventTimeShort(e: Pick<EventItem, "start">): string {
  const start = e.start?.trim() ?? "";
  return !start || start === ALL_DAY_TIME ? "Heldag" : start;
}

/** Förklaring till varför tiden står som den gör – visas på eventdetaljen. */
export function eventTimeNote(e: Pick<EventItem, "start" | "end">): string | null {
  const start = e.start?.trim() ?? "";
  if (!start || start === ALL_DAY_TIME) {
    return "Ingen tid angiven av arrangören – eventet pågår hela dagen.";
  }
  if (!e.end?.trim()) return "Sluttid saknas – kontrollera hos arrangören.";
  return null;
}

/** Ska eventet synas i appen just nu? */
export function isEventVisible(
  e: Pick<EventItem, "date" | "start" | "end">,
  now = Date.now(),
): boolean {
  const until = eventVisibleUntil(e);
  return until === null || now < until;
}
