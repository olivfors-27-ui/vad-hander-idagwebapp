import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Bookmark, CalendarHeart, Globe, List, MapPin, Share2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AppShell } from "@/components/hander/AppShell";
import { AvatarStack, CategoryChip, EventRow, priceLabel } from "@/components/hander/EventBits";
import { FilterButton, FilterSheet, QuickFilters, SortBar } from "@/components/hander/FilterSheet";
import { MapCanvas } from "@/components/hander/MapCanvas";
import { ShareSheet } from "@/components/hander/ShareSheet";
import { SourceTabs } from "@/components/hander/SourceTabs";
import { isTemporaryEvent, type SourceTab } from "@/lib/event-source";
import {
  CATEGORY_GRADIENT,
  PLACE_TYPES,
  categoryById,
  type EventItem,
  type Place,
} from "@/lib/hander-data";
import {
  defaultFilters,
  filterEvents,
  formatDay,
  sortEvents,
  useHander,
  type Filters,
  type SortMode,
} from "@/lib/hander-store";
import { eventTimeLabel } from "@/lib/event-time";
import { useIsLoggedIn } from "@/lib/auth-guard";
import { useDesktop } from "@/lib/use-desktop";
import { cn } from "@/lib/utils";
import { appUrl } from "@/lib/app-url";

export const Route = createFileRoute("/karta")({
  head: () => ({
    meta: [
      { title: "Karta – Tagalong" },
      { name: "description", content: "Se events och platser nära dig på kartan." },
      { property: "og:title", content: "Karta – Tagalong" },
      { property: "og:description", content: "Interaktiv karta med events och platser." },
    ],
  }),
  component: MapPage,
});

/**
 * Temporär av/på-knapp: döljer eller visar eventen som hämtas från Visit
 * Stockholms API. Ligger bredvid filterknappen på både mobil och desktop.
 */
function ApiEventsToggle({ on, onChange }: { on: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Event från Visit Stockholms API"
      title={
        on
          ? "Visit Stockholms API-event visas – tryck för att dölja dem"
          : "Visit Stockholms API-event är dolda – tryck för att visa dem"
      }
      onClick={() => onChange(!on)}
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border shadow-[var(--shadow-card)] transition-colors",
        on
          ? "border-transparent bg-[#627BD8] text-white"
          : "border-border bg-card text-muted-foreground",
      )}
    >
      <Globe className="h-4 w-4" />
    </button>
  );
}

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
  const [showApiEvents, setShowApiEvents] = useState(true);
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
  const visiblePlaces = useMemo(
    () => (showPlaces ? store.places : []),
    [showPlaces, store.places],
  );
  const all = useMemo(
    () =>
      source === "fasta"
        ? []
        : [...store.publicEvents, ...store.myPrivateEvents].filter(
            (event) => showApiEvents || !isTemporaryEvent(event),
          ),
    [store.publicEvents, store.myPrivateEvents, source, showApiEvents],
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
            <ViewToggle view={view} onChange={setView} />
            <FilterButton filters={filters} onOpen={() => setSheetOpen(true)} />
            <ApiEventsToggle on={showApiEvents} onChange={setShowApiEvents} />
          </div>
          <QuickFilters filters={filters} setFilters={setFilters} />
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
                <ApiEventsToggle on={showApiEvents} onChange={setShowApiEvents} />
                <div className="ml-auto">
                  <ViewToggle view={view} onChange={setView} />
                </div>
              </div>
              <QuickFilters filters={filters} setFilters={setFilters} />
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

          {selectedPlace && (
            <PlaceSheet place={selectedPlace} onClose={() => setSelectedPlace(null)} />
          )}
        </div>
      ) : (
        <div className="map-list-view space-y-3 px-4">
          <div className="rounded-2xl border border-border bg-card p-3 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">Lista</p>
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

/** Gemensamt bottenblad – ligger alltid ovanför kartkontroller och navigation. */
function Sheet({
  children,
  onClose,
  split = false,
}: {
  children: React.ReactNode;
  onClose: () => void;
  /** Tvåkolumnslayout på desktop (platsbladet) i stället för ett smalt kort. */
  split?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const startY = useRef(0);
  // På desktop fyller bladet hela skärmen och då finns inget att dra i.
  const desktop = useDesktop();

  const beginDrag = (event: React.PointerEvent) => {
    startY.current = event.clientY;
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const endDrag = (event: React.PointerEvent) => {
    const distance = event.clientY - startY.current;
    setDragging(false);
    if (distance < -48) setExpanded(true);
    else if (distance > 80 && expanded) setExpanded(false);
    else if (distance > 120) onClose();
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const sheet = (
    <>
      <div
        className={cn(
          "sheet-backdrop fixed inset-0 z-[700]",
          !expanded && "pointer-events-none bg-transparent",
        )}
        onClick={onClose}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          "sheet-panel fixed inset-x-0 bottom-0 z-[710] mx-auto w-full max-w-md overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom)+16px)]",
          expanded ? "max-h-[82vh]" : "max-h-[44vh]",
          dragging ? "transition-none" : "transition-[max-height] duration-200",
          split && "sheet-panel--split",
        )}
      >
        <div
          className={cn(
            "sticky top-0 z-10 flex items-center justify-between rounded-t-3xl bg-card/95 px-4 pb-1 pt-3 backdrop-blur",
            desktop ? "cursor-default" : "cursor-grab touch-none active:cursor-grabbing",
          )}
          onPointerDown={desktop ? undefined : beginDrag}
          onPointerUp={desktop ? undefined : endDrag}
          onPointerCancel={desktop ? undefined : () => setDragging(false)}
        >
          {!desktop && <span className="mx-auto h-1.5 w-10 rounded-full bg-border" />}
          <button
            type="button"
            onClick={onClose}
            aria-label="Stäng"
            className="absolute right-3 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-secondary-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-4 pt-2">{children}</div>
      </div>
    </>
  );

  // På desktop ska bladet ligga över hela fönstret, även sidomenyn – därför
  // portas det till body. I mobilen ligger det kvar i telefonramen.
  return desktop && typeof document !== "undefined" ? createPortal(sheet, document.body) : sheet;
}

function ActionRow({
  saved,
  onSave,
  onShare,
  planSearch,
  moreTo,
}: {
  saved: boolean;
  onSave: () => void;
  onShare: () => void;
  planSearch: { event?: string; place?: string };
  moreTo: React.ReactNode;
}) {
  // UI-guard: "Planera med kompisar" kräver inloggning.
  const loggedIn = useIsLoggedIn();
  return (
    <div className="map-sheet-actions sticky bottom-0 z-10 mt-4 space-y-2 pb-2 pt-2">
      {loggedIn && (
        <Link
          to="/skapa"
          className="map-sheet-primary flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold"
        >
          <CalendarHeart className="h-4 w-4" /> Planera med kompisar
        </Link>
      )}
      <div className="flex gap-2">
        {moreTo}
        <button
          type="button"
          onClick={onSave}
          aria-label={saved ? "Ta bort från sparat" : "Spara"}
          className={cn(
            "map-sheet-secondary flex items-center gap-1.5 rounded-2xl px-4 py-3 text-xs font-bold",
          )}
        >
          <Bookmark className={cn("h-4 w-4", saved && "fill-current")} />
          {saved ? "Sparad" : "Spara"}
        </button>
        <button
          type="button"
          onClick={onShare}
          aria-label="Dela"
          className="map-sheet-secondary flex items-center gap-1.5 rounded-2xl px-4 py-3 text-xs font-bold"
        >
          <Share2 className="h-4 w-4" /> Dela
        </button>
      </div>
    </div>
  );
}

const origin = () => (typeof window === "undefined" ? "https://hander.app" : window.location.origin);

function EventSheet({ event, onClose }: { event: EventItem; onClose: () => void }) {
  const store = useHander();
  const [share, setShare] = useState(false);
  const cat = categoryById(event.category);
  const url = `${origin()}/event/${event.id}`;

  return (
    <>
      <Sheet onClose={onClose}>
        <div
          className="map-sheet-card map-sheet-card--red"
        >
          {event.image ? (
            <div
              className="map-sheet-cover"
              style={{ backgroundImage: `url(${event.image})` }}
            >
              <span>{priceLabel(event.price, event.priceKnown)}</span>
            </div>
          ) : (
            <div
              className="map-sheet-cover"
              style={{ background: CATEGORY_GRADIENT[event.category] }}
            >
              <span>{priceLabel(event.price, event.priceKnown)}</span>
            </div>
          )}
          <div className="space-y-4 p-4">
            <h3 className="font-display text-2xl font-bold leading-tight">{event.name}</h3>
            <CategoryChip category={event.category} />
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-secondary/70 p-3">
                <p className="text-[11px] font-bold uppercase text-muted-foreground">När</p>
                <p className="text-sm font-bold">{formatDay(event.date)}</p>
                <p className="text-sm">{eventTimeLabel(event)}</p>
              </div>
              <div className="rounded-2xl bg-secondary/70 p-3">
                <p className="text-[11px] font-bold uppercase text-muted-foreground">Pris</p>
                <p className="text-sm font-bold text-primary">{priceLabel(event.price, event.priceKnown)}</p>
                <p className="text-xs text-muted-foreground">Betalas på plats</p>
              </div>
            </div>
            <div className="rounded-2xl border border-border p-3">
              <p className="flex items-center gap-2 text-sm font-bold">
                <MapPin className="h-4 w-4 text-primary" /> {event.place}
              </p>
              <p className="ml-6 text-xs text-muted-foreground">
                {event.address} · {event.distance} km bort
              </p>
            </div>
            <p className="text-sm leading-relaxed text-foreground/90">{event.description}</p>
            <div className="flex items-center gap-2">
              <AvatarStack ids={event.interested} />
              <span className="text-xs text-muted-foreground">
                {store.interestedCount(event)}{" "}
                {store.interestedCount(event) === 1 ? "person är" : "personer är"} intresserade
              </span>
            </div>
          </div>
        </div>

        <ActionRow
          saved={store.saved.includes(event.id)}
          onSave={() => store.toggleSaved(event.id)}
          onShare={() => setShare(true)}
          planSearch={{ event: event.id }}
          moreTo={
            <Link
              to="/event/$id"
              params={{ id: event.id }}
              className="map-sheet-ghost flex-1 rounded-2xl px-4 py-3 text-center text-xs font-bold"
            >
              Visa mer
            </Link>
          }
        />
      </Sheet>
      <ShareSheet
        open={share}
        onClose={() => setShare(false)}
        preview={{
          tagline: "Kolla vad som händer! 👀",
          title: event.name,
          emoji: cat.emoji,
          gradient: CATEGORY_GRADIENT[event.category],
          meta: `${formatDay(event.date)} ${eventTimeLabel(event)} · ${event.place}`,
          cta: "Öppna eventet",
          url,
          displayUrl: appUrl(`/event/${event.id}`),
          shareText: `${event.name} – ${formatDay(event.date)} ${eventTimeLabel(event)} på ${event.place}`,
        }}
      />
    </>
  );
}

function PlaceSheet({ place, onClose }: { place: Place; onClose: () => void }) {
  const store = useHander();
  const [share, setShare] = useState(false);
  const meta = PLACE_TYPES[place.type];
  const url = `${origin()}/karta?plats=${place.id}`;

  return (
    <>
      <Sheet onClose={onClose} split>
        {/* Samma uppdelning som eventpanelen: bilden till vänster och all info i
            en egen kolumn till höger. På mobil staplas de. */}
        <div className="place-sheet">
          <div className="place-sheet-media-wrap">
            <div
              className="place-sheet-media"
              style={{ background: `linear-gradient(135deg, ${meta.color}, ${meta.color}99)` }}
            >
              {/* Bilden ligger över färgytan, så en trasig bild bara visar gradienten. */}
              {place.image && (
                <img
                  src={place.image.src}
                  alt={place.name}
                  loading="lazy"
                  className="place-sheet-media-img"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              )}
              {!place.image && (
                <span className="place-sheet-media-emoji" aria-hidden>
                  {meta.emoji}
                </span>
              )}
              <span className="place-sheet-media-label">
                {meta.emoji} {meta.label}
              </span>
            </div>
            {/* Fri licens kräver att fotograf och licens står vid bilden. */}
            {place.image?.page && place.image.license && (
              <p className="place-sheet-credit">
                Foto:{" "}
                <a href={place.image.page} target="_blank" rel="noreferrer">
                  {place.image.credit ?? "Wikimedia Commons"}
                </a>{" "}
                · {place.image.license}
              </p>
            )}
          </div>

          <div className="place-sheet-body space-y-5">
            <div>
              <h3 className="font-display text-2xl font-bold leading-tight">{place.name}</h3>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="map-sheet-tag inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide">
                  <span aria-hidden>{meta.emoji}</span>
                  {meta.label}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-secondary/70 p-3">
                <p className="text-[11px] font-bold uppercase text-muted-foreground">Öppettider</p>
                <p className="text-sm font-bold">{place.open}</p>
              </div>
              <div className="rounded-2xl bg-secondary/70 p-3">
                <p className="text-[11px] font-bold uppercase text-muted-foreground">Avstånd</p>
                <p className="text-sm font-bold text-primary">{place.distance} km</p>
                <p className="text-xs text-muted-foreground">{place.price ?? "från city"}</p>
              </div>
            </div>

            <div className="rounded-2xl border border-border p-3">
              <p className="flex items-center gap-2 text-sm font-bold">
                <MapPin className="h-4 w-4 shrink-0 text-primary" /> {place.name}
              </p>
              <p className="ml-6 text-xs text-muted-foreground">
                {place.address} · {place.distance} km bort
              </p>
              {place.lat !== undefined && place.lng !== undefined && (
                <div className="mt-3 h-32 overflow-hidden rounded-xl">
                  {/* Minikartan centreras på platsens egen koordinat i stället
                      för att återanvända den sparade kartvyn. */}
                  <MapCanvas
                    events={[]}
                    places={[place]}
                    focus={{ lat: place.lat, lng: place.lng }}
                    initialZoom={15}
                    onSelectEvent={() => {}}
                  />
                </div>
              )}
            </div>

            {place.description && (
              <p className="text-sm leading-relaxed text-foreground/90">{place.description}</p>
            )}

            {/* Länken ligger ofta både i contact och link – visa den bara en gång. */}
            {place.link ? (
              <a
                href={place.link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex rounded-full border border-primary/35 px-3 py-1.5 text-xs font-bold text-primary"
              >
                Läs mer
              </a>
            ) : place.contact ? (
              <p className="text-xs break-words text-muted-foreground">{place.contact}</p>
            ) : null}

            <ActionRow
              saved={store.savedPlaces.includes(place.id)}
              onSave={() => store.toggleSavedPlace(place.id)}
              onShare={() => setShare(true)}
              planSearch={{ place: place.id }}
              moreTo={
                place.link ? (
                  <a
                    href={place.link}
                    target="_blank"
                    rel="noreferrer"
                    className="map-sheet-ghost flex-1 rounded-2xl px-4 py-3 text-center text-xs font-bold"
                  >
                    Visa mer
                  </a>
                ) : null
              }
            />
          </div>
        </div>
      </Sheet>
      <ShareSheet
        open={share}
        onClose={() => setShare(false)}
        preview={{
          tagline: "Visste ni att det här finns? 👀",
          title: place.name,
          emoji: meta.emoji,
          gradient: `linear-gradient(135deg, ${meta.color}, ${meta.color}99)`,
          meta: `${meta.label} · ${place.address}`,
          cta: "Se på kartan",
          url,
          displayUrl: appUrl(`/plats/${place.id}`),
          shareText: `${place.name} – ${meta.label} på ${place.address}`,
        }}
      />
    </>
  );
}
