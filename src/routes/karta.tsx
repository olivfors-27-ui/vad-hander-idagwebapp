import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { List, MapPin } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/hander/AppShell";
import { EventRow } from "@/components/hander/EventBits";
import { FilterButton, FilterSheet, SortBar } from "@/components/hander/FilterSheet";
import { MapCanvas } from "@/components/hander/MapCanvas";
import { PlaceSheet } from "@/components/hander/PlaceSheet";
import { SourceTabs } from "@/components/hander/SourceTabs";
import { type SourceTab } from "@/lib/event-source";
import { PLACE_TYPES, type EventItem, type Place } from "@/lib/hander-data";
import {
  defaultFilters,
  filterEvents,
  formatDay,
  sortEvents,
  useHander,
  type Filters,
  type SortMode,
} from "@/lib/hander-store";
import { seoHead } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/karta")({
  head: () =>
    seoHead({
      title: "Karta över evenemang och platser i Stockholm | Tagalong",
      description:
        "Interaktiv karta med evenemang och fasta platser i Stockholm. Filtrera på kategori och dag, och öppna varje träff direkt i kartan.",
      path: "/karta",
    }),
  component: MapPage,
});

// Vyns minne: filter, sortering och läge behålls när man öppnar ett event och
// går tillbaka – man slipper filtrera om varje gång.
const mapMemory: { filters: Filters; sort: SortMode; view: "karta" | "lista" } = {
  filters: defaultFilters,
  sort: "relevans",
  view: "karta",
};

function MapPage() {
  const store = useHander();
  const navigate = useNavigate();
  const [filters, setFilters] = useState<Filters>(mapMemory.filters);
  const [source, setSource] = useState<SourceTab>("bada");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [view, setView] = useState<"karta" | "lista">(mapMemory.view);
  const [sort, setSort] = useState<SortMode>(mapMemory.sort);

  useEffect(() => {
    mapMemory.filters = filters;
    mapMemory.sort = sort;
    mapMemory.view = view;
  }, [filters, sort, view]);

  const [selected, setSelected] = useState<EventItem | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [overlayHeight, setOverlayHeight] = useState(112);

  // Fasta platser är permanenta ställen; event är alltid tillfälliga. Därför
  // visar Fasta-fliken inga event alls, och Event-fliken inga platser.
  const showPlaces = source !== "event";
  const visiblePlaces = useMemo(() => (showPlaces ? store.places : []), [showPlaces, store.places]);
  const all = useMemo(
    () => (source === "fasta" ? [] : [...store.publicEvents, ...store.myPrivateEvents]),
    [store.publicEvents, store.myPrivateEvents, source],
  );
  const events = useMemo(() => sortEvents(filterEvents(all, filters), sort), [all, filters, sort]);

  // Filteroverlayn ligger ovanpå kartan. Vi mäter dess höjd så att sökfältet i
  // kartan läggs precis under filtren i stället för att hamna bakom dem.
  useEffect(() => {
    if (view !== "karta") return;
    const node = overlayRef.current;
    if (!node) return;
    const measure = () => setOverlayHeight(Math.ceil(node.getBoundingClientRect().height));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [view]);

  return (
    <AppShell
      title="Karta"
      subtitle={
        store.apiLoading
          ? "Läser in event från Visit Stockholm…"
          : source === "fasta"
            ? `${visiblePlaces.length} fasta platser nära dig`
            : `${events.length} event nära dig`
      }
    >
      {/* Verktygsraden hör bara till listvyn – i kartvyn ligger filtren som overlay
          ovanpå kartan i stället och tar ingen plats i layouten. */}
      {view === "lista" && (
        <div className="map-page-toolbar space-y-3 px-4 py-3">
          {/* Rubrik vänsterställd, i samma stil som hem-sektionerna: prick + squiggle under. */}
          <div className="map-discover-heading">
            <h2 className="map-discover-title font-display text-xl font-bold text-foreground">
              Upptäck
            </h2>
          </div>
          {/* Toggle + filter hålls på samma rad med tydlig luft mellan knapparna. */}
          <div className="map-controls flex items-center gap-3">
            <FilterButton filters={filters} onOpen={() => setSheetOpen(true)} />
            <div className="ml-auto">
              <ViewToggle view={view} onChange={setView} />
            </div>
          </div>
          <SourceTabs variant="mobile" className="mt-1" value={source} onChange={setSource} />
        </div>
      )}

      {view === "karta" ? (
        /* Helskärm: kartan täcker hela fliken (även bakom den flytande tabbaren)
           och filtren ligger som ett overlay högst upp i stället för att ta plats. */
        /* z-0 gör kartan till en egen stacking context: alla Leaflet-lager (panes
           och kontroller har z-index 400–700) stannar då under appens egna ytor,
           så att t.ex. filterbladet hamnar ovanpå kartan i stället för bakom. */
        <div className="absolute inset-0 z-0 overflow-hidden bg-[#e8eee5]">
          <div className="absolute inset-0">
            <MapCanvas
              events={events}
              places={visiblePlaces}
              zoomable
              searchable
              showPlaces={showPlaces}
              selectedId={selected?.id ?? selectedPlace?.id ?? null}
              searchTop={overlayHeight + 8}
              bottomInset={96}
              onSelectEvent={(event) => {
                void navigate({ to: "/event/$id", params: { id: event.id } });
              }}
              onSelectPlace={(p) => {
                setSelected(null);
                setSelectedPlace(p);
              }}
            />
          </div>

          {/* Filteroverlay. pointer-events-none på ramen så att kartan går att
              panorera i glappet mellan ytorna; själva korten fångar egna klick. */}
          <div
            ref={overlayRef}
            className="pointer-events-none absolute inset-x-0 top-0 z-[600] flex flex-col gap-2 px-3 pb-2"
            style={{ paddingTop: "max(10px, env(safe-area-inset-top))" }}
          >
            <div className="pointer-events-auto space-y-2 rounded-3xl border border-white/70 bg-white/80 p-2 shadow-[0_12px_30px_-18px_rgba(23,32,42,0.55)] backdrop-blur-xl">
              <div className="flex items-center gap-2">
                <FilterButton filters={filters} onOpen={() => setSheetOpen(true)} />
                <div className="ml-auto">
                  <ViewToggle view={view} onChange={setView} />
                </div>
              </div>
              <SourceTabs variant="mobile" className="mt-1" value={source} onChange={setSource} />
            </div>
          </div>

          {/* Liten kreditrad ovanför tabbaren – ersätter det gamla infokortet. */}
          <div
            className="pointer-events-none absolute inset-x-0 z-[550] flex px-3"
            style={{ bottom: "calc(92px + env(safe-area-inset-bottom))" }}
          >
            <span className="rounded-full bg-white/85 px-2.5 py-1 text-[10px] font-semibold text-foreground/60 shadow-sm backdrop-blur">
              {source === "fasta"
                ? `${visiblePlaces.length} fasta platser`
                : `${events.length} träffar · ${source === "event" ? "temporära event" : "alla event"}`}
            </span>
          </div>
        </div>
      ) : (
        <div className="map-list-view space-y-3 px-4">
          <div className="rounded-2xl border border-border bg-card p-3 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">
                  Lista
                </p>
                <p className="mt-0.5 text-sm font-semibold">
                  {source === "fasta"
                    ? `${visiblePlaces.length} ställen att gå till när som helst`
                    : `${events.length} event att välja mellan`}
                </p>
              </div>
              <List className="h-5 w-5 text-primary" aria-hidden />
            </div>
          </div>
          {source === "fasta" ? (
            <>
              {visiblePlaces.map((place) => {
                const meta = PLACE_TYPES[place.type];
                return (
                  <button
                    key={place.id}
                    type="button"
                    onClick={() => setSelectedPlace(place)}
                    className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left shadow-[var(--shadow-card)]"
                  >
                    <span
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#E45048] text-base text-white"
                      aria-hidden
                    >
                      {meta?.emoji ?? "📍"}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{place.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {meta?.label ?? "Plats"} · {place.address}
                      </span>
                    </span>
                  </button>
                );
              })}
              {visiblePlaces.length === 0 && (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Inga fasta platser än.
                </p>
              )}
            </>
          ) : (
            <>
              <SortBar sort={sort} setSort={setSort} />
              {Object.entries(
                events.reduce<Record<string, EventItem[]>>((acc, e) => {
                  const key = formatDay(e.date);
                  (acc[key] ||= []).push(e);
                  return acc;
                }, {}),
              ).map(([day, list]) => (
                <div key={day} className="space-y-2">
                  <p className="pt-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    {day}
                  </p>
                  {list.map((e) => (
                    <EventRow key={e.id} event={e} />
                  ))}
                </div>
              ))}
              {events.length === 0 && (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Inga event matchar dina filter.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* Platsbladet ligger utanför vyerna, så att det öppnas både från kartan
          och från listan. */}
      {selectedPlace && <PlaceSheet place={selectedPlace} onClose={() => setSelectedPlace(null)} />}

      <FilterSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        filters={filters}
        setFilters={setFilters}
      />
    </AppShell>
  );
}

/** Växel mellan kart- och listvy. Samma växel syns i båda lägena. */
function ViewToggle({
  view,
  onChange,
}: {
  view: "karta" | "lista";
  onChange: (next: "karta" | "lista") => void;
}) {
  return (
    <div
      role="group"
      aria-label="Visa som"
      className="map-view-toggle flex h-11 shrink-0 items-center gap-1 rounded-full border border-border bg-card/90 p-1 shadow-sm"
    >
      {(
        [
          { id: "karta", label: "Karta", Icon: MapPin },
          { id: "lista", label: "Lista", Icon: List },
        ] as const
      ).map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-pressed={view === id}
          className={cn(
            "flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors",
            view === id
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-secondary",
          )}
        >
          <Icon className="h-4 w-4" />
          {label}
        </button>
      ))}
    </div>
  );
}
