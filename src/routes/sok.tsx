import { createFileRoute, Link } from "@tanstack/react-router";
import "@/styles/search-fixes.css";
import { MapPin, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/hander/AppShell";
import { DesktopExplore } from "@/components/hander/DesktopExplore";
import { EventRow } from "@/components/hander/EventBits";
import { FilterButton, FilterSheet, QuickFilters, SortBar } from "@/components/hander/FilterSheet";
import {
  CATEGORIES,
  DISCOVERY_TYPES,
  PLACE_TYPES,
  categoryById,
  isStockholmMetroEvent,
  isStockholmMetroPlace,
  type CategoryId,
  type Place,
} from "@/lib/hander-data";
import {
  defaultFilters,
  filterEvents,
  sortEvents,
  useHander,
  type Filters,
  type SortMode,
} from "@/lib/hander-store";
import { searchProfiles, type Profile } from "@/lib/profiles";
import { seoHead } from "@/lib/seo";
import { useDesktop } from "@/lib/use-desktop";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sok")({
  // Sökresultat ska inte indexeras (tunna sidor med samma innehåll), men
  // länkarna till evenemangen får följas.
  head: () =>
    seoHead({
      title: "Sök evenemang och platser – Tagalong",
      description:
        "Sök bland evenemang, aktiviteter, platser, adresser och kategorier i Stockholm.",
      path: "/sok",
      robots: "noindex, follow",
    }),
  validateSearch: (search: Record<string, unknown>): { q?: string } => {
    const term = typeof search["q"] === "string" ? search["q"].trim() : "";
    return term ? { q: term } : {};
  },
  component: SearchPage,
});

// Sökvyns minne: sökord, filter och sortering ligger kvar när man öppnar ett
// event och går tillbaka, i stället för att nollställas.
const searchMemory: { q: string; filters: Filters; sort: SortMode } = {
  q: "",
  filters: defaultFilters,
  sort: "relevans",
};

function SearchPage() {
  const store = useHander();
  const { q: initialQuery } = Route.useSearch();
  const [q, setQ] = useState(initialQuery || searchMemory.q);
  const [filters, setFilters] = useState<Filters>(searchMemory.filters);
  const [sort, setSort] = useState<SortMode>(searchMemory.sort);

  useEffect(() => {
    searchMemory.q = q;
    searchMemory.filters = filters;
    searchMemory.sort = sort;
  }, [q, filters, sort]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [people, setPeople] = useState<Profile[]>([]);
  const [peopleError, setPeopleError] = useState(false);
  const query = q.trim().toLowerCase();
  const accountId = store.account?.id;

  // Personen-sökning mot riktiga profiler (användarnamn/visningsnamn).
  // Kräver inloggning: utloggade ska inte kunna lista konton, och kan ändå
  // inte följa någon.
  useEffect(() => {
    const term = q.trim();
    if (!accountId || term.length < 1) {
      setPeople([]);
      setPeopleError(false);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void searchProfiles(term, accountId)
        .then((found) => {
          if (!active) return;
          setPeople(found);
          setPeopleError(false);
        })
        .catch(() => {
          if (!active) return;
          setPeople([]);
          setPeopleError(true);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, accountId]);

  // Bara event i Storstockholm – samma avgränsning som desktop-sökningen.
  const allEvents = useMemo(
    () => [...store.publicEvents, ...store.myPrivateEvents].filter(isStockholmMetroEvent),
    [store.publicEvents, store.myPrivateEvents],
  );

  const events = useMemo(() => {
    const base = filterEvents(allEvents, filters);
    const matched = query
      ? base.filter((e) =>
          `${e.name} ${e.place} ${e.address} ${e.description} ${e.category} ${
            categoryById(e.category).label
          }`
            .toLowerCase()
            .includes(query),
        )
      : base;
    return sortEvents(matched, sort);
  }, [allEvents, filters, query, sort]);

  const matchPlace = (p: Place) =>
    `${p.name} ${p.description} ${p.address} ${PLACE_TYPES[p.type].label}`
      .toLowerCase()
      .includes(query);

  const activities = query
    ? store.places.filter(
        (p) => DISCOVERY_TYPES.includes(p.type) && isStockholmMetroPlace(p) && matchPlace(p),
      )
    : [];
  const places = query
    ? store.places.filter(
        (p) => !DISCOVERY_TYPES.includes(p.type) && isStockholmMetroPlace(p) && matchPlace(p),
      )
    : [];
  const users = query ? people : [];
  const cats = query
    ? CATEGORIES.filter((c) => c.label.toLowerCase().includes(query) || c.id.includes(query))
    : [];

  const toggleCat = (id: CategoryId) =>
    setFilters({
      ...filters,
      categories: filters.categories.includes(id)
        ? filters.categories.filter((x) => x !== id)
        : [...filters.categories, id],
    });

  const nothing =
    query &&
    !events.length &&
    !places.length &&
    !activities.length &&
    !users.length &&
    !cats.length;

  // Desktop (≥1024px): Utforska-vyn med sökfält, flikar och rutnät.
  const desktop = useDesktop();
  if (desktop) {
    return (
      <AppShell title="Sök">
        <DesktopExplore initialQuery={initialQuery ?? ""} />
      </AppShell>
    );
  }

  return (
    <AppShell title="Sök" subtitle="Hitta något att göra!">
      <div className="space-y-5 p-4">
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Sök event, aktivitet, plats, adress eller person"
            className="flex-1 bg-transparent text-sm outline-none"
          />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Rensa sökning">
              <X className="h-4 w-4 text-muted-foreground" />
            </button>
          )}
        </div>

        {!accountId && (
          <p className="text-xs text-muted-foreground">
            Logga in för att söka på personer och följa dem.
          </p>
        )}

        {accountId && peopleError && (
          <p className="text-xs text-muted-foreground">
            Kunde inte söka personer just nu. Försök igen om en stund.
          </p>
        )}

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <FilterButton filters={filters} onOpen={() => setSheetOpen(true)} />
            <span className="text-xs text-muted-foreground">{events.length} event</span>
          </div>
          <QuickFilters filters={filters} setFilters={setFilters} />
          <SortBar sort={sort} setSort={setSort} />
        </div>

        {cats.length > 0 && (
          <Group title="Kategorier">
            <div className="flex flex-wrap gap-2">
              {cats.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCat(c.id)}
                  className={cn(
                    "rounded-full min-h-9 px-3.5 py-2 text-xs font-bold",
                    filters.categories.includes(c.id)
                      ? "bg-primary text-primary-foreground"
                      : "bg-accent text-accent-foreground",
                  )}
                >
                  {c.emoji} {c.label}
                </button>
              ))}
            </div>
          </Group>
        )}

        <Group title={`Event (${events.length})`}>
          {events.length ? (
            <div className="space-y-2">
              {events.map((e) => (
                <EventRow key={e.id} event={e} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Inga event matchar sökning och filter.</p>
          )}
        </Group>

        {activities.length > 0 && (
          <Group title={`Aktiviteter (${activities.length})`}>
            <div className="space-y-2">
              {activities.map((p) => (
                <PlaceRow key={p.id} place={p} />
              ))}
            </div>
          </Group>
        )}

        {places.length > 0 && (
          <Group title="Platser & adresser">
            <div className="space-y-2">
              {places.map((p) => (
                <PlaceRow key={p.id} place={p} />
              ))}
            </div>
          </Group>
        )}

        {users.length > 0 && (
          <Group title="Personer">
            <div className="space-y-2">
              {users.map((u) => {
                const following = store.following.includes(u.id);
                return (
                  <div
                    key={u.id}
                    className="flex items-center gap-3 rounded-2xl border border-border p-3"
                  >
                    <Link
                      to="/anvandare/$username"
                      params={{ username: u.username }}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-lg">
                        {u.avatarEmoji}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{u.name}</p>
                        <p className="truncate text-xs text-muted-foreground">@{u.username}</p>
                      </div>
                    </Link>
                    <button
                      type="button"
                      onClick={() => store.toggleFollow(u.id)}
                      className={cn(
                        "shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold",
                        following
                          ? "bg-secondary text-secondary-foreground"
                          : "bg-primary text-primary-foreground",
                      )}
                    >
                      {following ? "Följer" : "Följ"}
                    </button>
                  </div>
                );
              })}
            </div>
          </Group>
        )}

        {nothing && (
          <p className="py-10 text-center text-sm text-muted-foreground">Inga träffar för "{q}".</p>
        )}
      </div>

      <FilterSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        filters={filters}
        setFilters={setFilters}
      />
    </AppShell>
  );
}

function PlaceRow({ place }: { place: Place }) {
  const store = useHander();
  const saved = store.savedPlaces.includes(place.id);
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border p-3">
      <span className="text-xl">{PLACE_TYPES[place.type].emoji}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{place.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {PLACE_TYPES[place.type].label} · {place.distance} km
        </p>
        <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
          <MapPin className="h-3 w-3 shrink-0" /> {place.address}
        </p>
      </div>
      <button
        type="button"
        onClick={() => store.toggleSavedPlace(place.id)}
        className={cn(
          "shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold",
          saved ? "bg-primary text-primary-foreground" : "bg-secondary",
        )}
      >
        {saved ? "Sparad" : "Spara"}
      </button>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</p>
      {children}
    </section>
  );
}
