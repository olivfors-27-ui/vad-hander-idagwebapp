import { Link } from "@tanstack/react-router";
import { ArrowRight, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { EventRow } from "@/components/hander/EventBits";
import { PLACE_TYPES, type EventItem, type Place, type PlaceType } from "@/lib/hander-data";

/** De fyra SEO-sidorna. Används för intern länkning mellan dem. */
export const LANDING_PAGES = [
  {
    to: "/evenemang-stockholm",
    label: "Evenemang i Stockholm",
    text: "Datum, tider och platser just nu.",
  },
  {
    to: "/aktiviteter-stockholm",
    label: "Aktiviteter i Stockholm",
    text: "Karaoke, klättring, escape room och mer.",
  },
  {
    to: "/saker-att-gora-idag",
    label: "Saker att göra idag",
    text: "Evenemang idag, museer och utomhus.",
  },
  {
    to: "/aktiviteter-med-vanner",
    label: "Aktiviteter med vänner",
    text: "Saker ni kan göra tillsammans.",
  },
] as const;

const byName = (a: Place, b: Place) => a.name.localeCompare(b.name, "sv");

/** Platser i bokstavsordning. */
export function sortPlaces(places: Place[]): Place[] {
  return places.slice().sort(byName);
}

/**
 * Tar några platser av varje typ, så listan speglar sidans löfte (t.ex. karaoke,
 * klättring och escape room) i stället för att bara visa en enda typ.
 */
export function pickByType(places: Place[], types: PlaceType[], perType = 3): Place[] {
  const picked: Place[] = [];
  for (const type of types) {
    picked.push(
      ...places
        .filter((place) => place.type === type)
        .sort(byName)
        .slice(0, perType),
    );
  }
  return picked;
}

/**
 * Sidans rubrik. Toppraden visar en kort flik som på övriga sidor, och den
 * fullständiga rubriken står här – samma mönster som på en eventsida.
 */
export function LandingHeader({ title, lead }: { title: string; lead?: string }) {
  return (
    <header className="space-y-1.5">
      <h1 className="font-display text-2xl font-bold leading-tight text-[#2A2421]">{title}</h1>
      {lead ? <p className="text-sm font-semibold text-[#E45048]">{lead}</p> : null}
    </header>
  );
}

export function LandingIntro({ children }: { children: ReactNode }) {
  return <p className="text-[15px] leading-relaxed text-[#4A4038]">{children}</p>;
}

export function LandingSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-lg font-bold text-[#2A2421]">{title}</h2>
      {children}
    </section>
  );
}

export function LandingText({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-relaxed text-[#4A4038]">{children}</p>;
}

/** Riktiga platser ur appens data. Länken går till kartan. */
export function PlaceList({ places, limit = 12 }: { places: Place[]; limit?: number }) {
  const shown = places.slice(0, limit);
  if (shown.length === 0) return null;
  return (
    <ul className="space-y-2">
      {shown.map((place) => {
        const meta = PLACE_TYPES[place.type];
        return (
          <li
            key={place.id}
            className="rounded-2xl border border-border bg-card p-3 shadow-[var(--shadow-card)]"
          >
            <p className="flex items-center gap-2 text-sm font-bold text-[#2A2421]">
              <span aria-hidden>{meta.emoji}</span>
              {place.link ? (
                <a
                  href={place.link}
                  target="_blank"
                  rel="noreferrer"
                  className="underline-offset-2 hover:underline"
                >
                  {place.name}
                </a>
              ) : (
                place.name
              )}
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
              <MapPin className="h-3 w-3 shrink-0" />
              {meta.label}
              {place.address && place.address.trim().toLowerCase() !== "stockholm"
                ? ` · ${place.address}`
                : ""}
            </p>
            {place.description ? (
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#4A4038]">
                {place.description}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Riktiga kommande event. Varje rad länkar till eventets egen sida. */
export function EventList({ events, limit = 8 }: { events: EventItem[]; limit?: number }) {
  const shown = events.slice(0, limit);
  if (shown.length === 0) return null;
  return (
    <div className="space-y-2">
      {shown.map((event) => (
        <EventRow key={event.id} event={event} />
      ))}
    </div>
  );
}

/** Sidor som en guide får länka till. */
type CtaTarget =
  | "/"
  | "/karta"
  | "/planer"
  | "/skapa-plan"
  | "/aktiviteter-stockholm"
  | "/evenemang-stockholm"
  | "/saker-att-gora-idag"
  | "/aktiviteter-med-vanner";

/** Länk till kartan eller till en annan SEO-sida. */
export function LandingCta({ to, children }: { to: CtaTarget; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground"
    >
      {children}
      <ArrowRight className="h-4 w-4" />
    </Link>
  );
}

/** Intern länkning mellan de fyra sidorna, utan den sida man står på. */
export function LandingNav({ current }: { current: string }) {
  const others = LANDING_PAGES.filter((page) => page.to !== current);
  return (
    <section className="space-y-3 pt-2">
      <h2 className="font-display text-lg font-bold text-[#2A2421]">Läs vidare</h2>
      <div className="grid grid-cols-1 gap-2">
        {others.map((page) => (
          <Link
            key={page.to}
            to={page.to}
            className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-[var(--shadow-card)]"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">{page.label}</span>
              <span className="block text-xs text-muted-foreground">{page.text}</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-primary" />
          </Link>
        ))}
      </div>
    </section>
  );
}
