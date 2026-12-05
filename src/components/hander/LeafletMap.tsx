import L, { divIcon, point, type LatLngExpression } from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { createPortal } from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { CircleMarker, MapContainer, TileLayer, useMap } from "react-leaflet";
import "leaflet.markercluster";
import {
  Baby,
  BookOpen,
  Drama,
  Film,
  GraduationCap,
  MapPin,
  Martini,
  Music2,
  Palette,
  PartyPopper,
  ShoppingBag,
  ShoppingBasket,
  Utensils,
  Volleyball,
  Trees,
  Sparkles,
  Crosshair,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { geocode, isInSweden, type GeoHit } from "@/lib/geocode";
import { isTemporaryEvent } from "@/lib/event-source";
import {
  CATEGORY_COLOR,
  PLACE_TYPES,
  geoOf,
  type CategoryId,
  type EventItem,
  type Place,
} from "@/lib/hander-data";
import { isHappeningNow, useHander } from "@/lib/hander-store";
import { DEFAULT_MAP_VIEW, readMapView, saveMapView } from "@/lib/map-view";
import { cn } from "@/lib/utils";
import type { GeoPoint } from "./MapCanvas";

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const CATEGORY_ICON: Record<CategoryId, typeof Sparkles> = {
  musik: Music2,
  fest: PartyPopper,
  uteliv: Martini,
  student: GraduationCap,
  sport: Volleyball,
  mat: Utensils,
  kultur: Palette,
  film: Film,
  teater: Drama,
  marknad: ShoppingBasket,
  familj: Baby,
  shopping: ShoppingBag,
  plugg: BookOpen,
  utomhus: Trees,
  ovrigt: Sparkles,
} as const;
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
/**
 * Grå markering för temporära API-event. Färgen kommer från CSS-variabeln som
 * flödeskorten också använder, så karta och flöde aldrig kan glida isär.
 */
const withTemporaryRing = (shadow: string, temporary: boolean) =>
  temporary ? `${shadow},0 0 0 3px var(--hander-api-ring)` : shadow;

const PIN_SHADOW = "0 2px 8px #17202a88";

/** Färgerna som skiljer fasta platser från temporära event. */
const FAST_COLOR = "#E45048";
const TEMPORARY_COLOR = "#465BC4";
const BOTH_COLOR = "#15803D";

/** Jämför platsnamn mellan listan och API:ts platsfält. */
const normalizePlaceName = (value: string) =>
  value
    .toLowerCase()
    .replace(/["“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();

type EventPinOptions = {
  category: EventItem["category"];
  color: string;
  live: boolean;
  selected: boolean;
  temporary: boolean;
};

const eventPin = ({ category, color, live, selected, temporary }: EventPinOptions) => {
  const Icon = CATEGORY_ICON[category] ?? Sparkles;
  const iconHtml = renderToStaticMarkup(<Icon size={17} strokeWidth={2.4} aria-hidden="true" />);
  const label = temporary ? `${category}, temporärt event` : category;
  const classes = cn("hander-pin-dot", selected && "is-selected", temporary && "is-temporary");
  return divIcon({
    className: "hander-leaflet-pin",
    html: `<span class="${classes}" role="img" aria-label="${escapeHtml(label)}" style="position:relative;display:grid;width:38px;height:38px;place-items:center;border:3px solid #fff;border-radius:50% 50% 50% 8px;background:${color};color:#fff;box-shadow:${withTemporaryRing(PIN_SHADOW, temporary)};transform:rotate(-45deg);--pin-icon-size:17px;${selected ? "outline:3px solid #394fc4;outline-offset:2px;" : ""}"><span aria-hidden="true" style="display:grid;place-items:center;transform:rotate(45deg)">${iconHtml}</span>${live ? '<i aria-hidden="true" style="position:absolute;top:-3px;right:-3px;width:10px;height:10px;border:2px solid #fff;border-radius:50%;background:#22c55e"></i>' : ""}</span>`,
    iconSize: [42, 48],
    iconAnchor: [21, 46],
  });
};

/**
 * Fast plats: en kartnål i stället för en prick – spetsen sitter på platsen och
 * formen skiljer dem från eventens större nålar och klustrens cirklar.
 */
const placePin = (color: string) =>
  divIcon({
    className: "hander-leaflet-place",
    html: `<span class="hander-place-pin" style="background:${color}"></span>`,
    iconSize: [38, 46],
    iconAnchor: [19, 46],
  });

/** Vad en markering föreställer – så att klustret kan färgas efter innehåll. */
const markerKind = new WeakMap<L.Marker, "fast" | "event">();
/** Nålens färg, så att en klunga av fasta platser får samma färg som nålarna. */
const markerColor = new WeakMap<L.Marker, string>();

const clusterIcon = (cluster: L.MarkerCluster) => {
  const count = cluster.getChildCount();
  const children = cluster.getAllChildMarkers();
  const fastMarkers = children.filter((marker) => markerKind.get(marker) === "fast");
  const fast = fastMarkers.length;
  const events = count - fast;
  // Samma färgspråk som nålarna: platsernas egen typfärg när gruppen bara
  // innehåller en typ, annars rött för enbart fasta platser, blått för enbart
  // event och grönt när gruppen blandar dem.
  const fastColors = new Set(fastMarkers.map((marker) => markerColor.get(marker)));
  const singleFastColor = fastColors.size === 1 ? [...fastColors][0] : undefined;
  const color =
    events === 0
      ? (singleFastColor ?? FAST_COLOR)
      : fast === 0
        ? TEMPORARY_COLOR
        : BOTH_COLOR;
  const label =
    events === 0 ? `${count} fasta platser` : fast === 0 ? `${count} event` : `${count} träffar`;
  const size = count > 99 ? 60 : 50;
  return divIcon({
    html: `<span class="hander-cluster-label" role="img" aria-label="${label}" style="display:grid;width:100%;height:100%;place-items:center;border:3px solid #fff;border-radius:50%;background:${color};color:#fff;font-size:14px;font-weight:800;box-shadow:${PIN_SHADOW}">${count}</span>`,
    className: "hander-leaflet-cluster",
    iconSize: point(size, size),
  });
};

function MapLayers({
  events,
  places,
  selectedId,
  onSelectEvent,
  onSelectPlace,
}: {
  events: EventItem[];
  places: { place: Place; geo: GeoPoint; color: string }[];
  selectedId: string | null | undefined;
  onSelectEvent: (event: EventItem) => void;
  onSelectPlace?: ((place: Place) => void) | undefined;
}) {
  const map = useMap();
  useEffect(() => {
    const cluster = new L.MarkerClusterGroup({
      chunkedLoading: true,
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      // Större radie = färre och större bollar, lättare att träffa vid översikt.
      maxClusterRadius: 90,
      iconCreateFunction: clusterIcon,
    });
    const markers = events.flatMap((event) => {
      const geo = geoOf(event);
      if (!geo) return [];
      const temporary = isTemporaryEvent(event);
      // Temporära event är blå; appens egna event behåller sin kategori.
      const color =
        event.visibility === "private"
          ? "#64748b"
          : temporary
            ? TEMPORARY_COLOR
            : (CATEGORY_COLOR[event.category] ?? FAST_COLOR);
      const marker = L.marker([geo.lat, geo.lng], {
        icon: eventPin({
          category: event.category,
          color,
          live: isHappeningNow(event),
          selected: selectedId === event.id,
          temporary,
        }),
        title: event.name,
        alt: event.name,
        keyboard: true,
      });
      markerKind.set(marker, "event");
      marker.on("click", () => onSelectEvent(event));
      return [marker];
    });
    // De fasta platserna ligger i samma klustergrupp som eventen – annars låg
    // hundratals punkter ovanpå varandra i city utan möjlighet att zooma isär.
    const placeMarkers = places.map(({ place, geo, color }) => {
      const marker = L.marker([geo.lat, geo.lng], {
        icon: placePin(color),
        title: place.name,
        alt: place.name,
        keyboard: true,
      });
      markerKind.set(marker, "fast");
      markerColor.set(marker, color);
      marker.on("click", () => onSelectPlace?.(place));
      return marker;
    });
    cluster.addLayers([...markers, ...placeMarkers]);
    map.addLayer(cluster);
    return () => {
      map.removeLayer(cluster);
      cluster.clearLayers();
    };
  }, [events, map, onSelectEvent, onSelectPlace, places, selectedId]);
  return null;
}

function MapControls({ center }: { center: GeoPoint }) {
  const map = useMap();
  const container = map.getContainer();
  const controlRoot = container.querySelector<HTMLElement>(".leaflet-control-container");
  // Samma position som avstånden räknas från. Knappen frågar bara om
  // tillåtelse när användaren själv trycker – aldrig vid sidladdning.
  const { userLocation, locationStatus, askForLocation } = useHander();
  const locating = locationStatus === "asking";

  const goToUser = async () => {
    const target = userLocation ?? (await askForLocation());
    if (!target) {
      toast.error("Kunde inte hämta din position. Avstånden räknas från Stockholm.");
      return;
    }
    map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 15), { duration: 0.6 });
  };

  return controlRoot
    ? createPortal(
        <div className="leaflet-controls">
          <button
            type="button"
            aria-label="Zooma in"
            onClick={() => map.zoomIn()}
            className="leaflet-control-button"
          >
            +
          </button>
          <button
            type="button"
            aria-label="Zooma ut"
            onClick={() => map.zoomOut()}
            className="leaflet-control-button"
          >
            −
          </button>
          <button
            type="button"
            aria-label="Visa min position"
            title="Visa min position"
            aria-busy={locating}
            disabled={locating || locationStatus === "unsupported"}
            onClick={() => void goToUser()}
            className="leaflet-control-button disabled:opacity-50"
          >
            <Crosshair className={cn("h-4 w-4", locating && "animate-spin")} />
          </button>
          <button
            type="button"
            aria-label="Återställ kartan"
            title="Återställ kartan"
            onClick={() => map.setView([center.lat, center.lng], 13)}
            className="leaflet-control-button"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>,
        controlRoot,
      )
    : null;
}

function InvalidateMapSize() {
  const map = useMap();
  useEffect(() => {
    // invalidateSize() behåller kartans geografiska centrum (pan: true) även när
    // ytan ändrar storlek. Leaflets inbyggda resize-hantering använder pan: false
    // och flyttar då centrum med halva storleksskillnaden – det var det som gjorde
    // att en återställd vy drev några pixlar. Därför är trackResize avstängt på
    // MapContainer och vi följer ytans storlek med en ResizeObserver i stället.
    const resize = () => map.invalidateSize();
    const frame = requestAnimationFrame(resize);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => resize());
    observer?.observe(map.getContainer());
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [map]);
  return null;
}

/** Låter föräldern få tag i kartinstansen utan att själv ligga i kartans kontext. */
function MapBridge({ onReady }: { onReady: (map: L.Map) => void }) {
  const map = useMap();
  useEffect(() => {
    onReady(map);
  }, [map, onReady]);
  return null;
}

/** Sparar vyn när användaren panorerar/zoomar så att den kan återställas vid återkomst. */
function MapViewMemory() {
  const map = useMap();
  useEffect(() => {
    const saved = readMapView();
    // Vi sparar bara när ANVÄNDAREN flyttat kartan. Att spara vid mount skulle
    // läsa av getCenter() medan kartytan fortfarande kan ändra storlek, vilket
    // gjorde att vyn drev några pixlar för varje gång man gick in och ut ur ett event.
    let userDriven = false;
    let applying = false;

    const markUser = () => {
      if (!applying) userDriven = true;
    };
    const persist = () => {
      if (!userDriven) return;
      userDriven = false;
      const c = map.getCenter();
      saveMapView({ lat: c.lat, lng: c.lng, zoom: map.getZoom() });
    };

    const frame = requestAnimationFrame(() => {
      if (saved) {
        applying = true;
        map.setView([saved.lat, saved.lng], saved.zoom, { animate: false });
        applying = false;
      }
      // Lyssna först efter att MapContainers egen startvy satts – annars skulle
      // den räknas som en användarändring och sparas av misstag.
      map.on("dragstart", markUser);
      map.on("zoomstart", markUser);
      map.on("moveend", persist);
      map.on("zoomend", persist);
    });

    return () => {
      cancelAnimationFrame(frame);
      map.off("dragstart", markUser);
      map.off("zoomstart", markUser);
      map.off("moveend", persist);
      map.off("zoomend", persist);
    };
  }, [map]);
  return null;
}

/**
 * Platssökning ovanpå kartan. Renderas som syskon till kartcontainern (inte i
 * Leaflets hörncontainer, som är 0×0 och därför klämde ihop sökfältet) och har
 * därför alltid full bredd. Bara EN sökikon: den vänstra ikonen ÄR knappen som
 * startar sökningen – tidigare fanns både en dekorativ ikon och en separat
 * submit-knapp med samma ikon, vilket gav två förstoringsglas.
 */
function MapSearch({ map, top }: { map: L.Map; top: number }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<GeoHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  // Ett förslag som precis valts ska inte starta en ny sökning på den ifyllda texten.
  const skipNextFetch = useRef(false);
  // Sant när användaren stängt listan (Escape/klick utanför) – då får ett sent svar
  // inte öppna den igen.
  const dismissed = useRef(false);

  const term = query.trim();
  const showList = open && term.length >= 3;

  // Sök med kort fördröjning medan man skriver och visa träffarna som en lista.
  useEffect(() => {
    if (skipNextFetch.current) {
      skipNextFetch.current = false;
      return;
    }
    if (term.length < 3) {
      abortRef.current?.abort();
      setHits([]);
      setSearched(false);
      setOpen(false);
      setSearching(false);
      return;
    }
    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setSearching(true);
      void (async () => {
        try {
          const result = await geocode(term, controller.signal);
          if (controller.signal.aborted) return;
          setHits(result.slice(0, 6));
          setActive(0);
          setSearched(true);
          if (!dismissed.current) setOpen(true);
        } catch {
          /* avbruten eller nätverksfel – listan behåller sina tidigare träffar */
        } finally {
          if (abortRef.current === controller) setSearching(false);
        }
      })();
    }, 400);
    return () => clearTimeout(timer);
  }, [term]);

  // Klick utanför stänger listan.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (formRef.current?.contains(event.target as Node)) return;
      dismissed.current = true;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const choose = (hit: GeoHit) => {
    skipNextFetch.current = true;
    dismissed.current = true;
    setQuery(hit.short);
    setHits([]);
    setSearched(false);
    setOpen(false);
    map.flyTo([hit.lat, hit.lng], 16);
    inputRef.current?.blur();
  };

  const submit = () => {
    const hit = hits[Math.min(active, Math.max(hits.length - 1, 0))];
    if (open && hit) choose(hit);
    else inputRef.current?.focus();
  };

  return (
    <form
      ref={formRef}
      className="leaflet-search"
      role="search"
      style={{ top }}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <button
        type="submit"
        aria-label="Sök"
        // Ikonen är alltid klickbar: med för kort sökord flyttas fokus till
        // fältet i stället för att knappen ser inaktiv ut.
        onClick={(event) => {
          if (term.length < 3) {
            event.preventDefault();
            inputRef.current?.focus();
          }
        }}
        className="leaflet-search-icon"
      >
        {searching ? (
          <span
            className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-primary border-r-transparent"
            aria-hidden="true"
          />
        ) : (
          <Search className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
        )}
      </button>
      <input
        ref={inputRef}
        value={query}
        role="combobox"
        aria-expanded={showList}
        aria-controls="map-search-hits"
        aria-autocomplete="list"
        aria-activedescendant={showList && hits.length > 0 ? `map-search-hit-${active}` : undefined}
        onChange={(event) => {
          dismissed.current = false;
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          if (hits.length > 0 && !dismissed.current) setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            dismissed.current = true;
            setOpen(false);
            inputRef.current?.blur();
            return;
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            if (!showList || hits.length === 0) return;
            event.preventDefault();
            setActive((index) => {
              const next = event.key === "ArrowDown" ? index + 1 : index - 1;
              return (next + hits.length) % hits.length;
            });
          }
        }}
        placeholder="Sök adress eller plats"
        aria-label="Sök adress eller plats"
        autoComplete="off"
        enterKeyHint="search"
      />
      {query && (
        <button
          type="button"
          aria-label="Rensa sökning"
          className="leaflet-search-icon"
          onClick={() => {
            skipNextFetch.current = true;
            dismissed.current = true;
            setQuery("");
            setHits([]);
            setSearched(false);
            setOpen(false);
            inputRef.current?.focus();
          }}
        >
          <X className="h-4 w-4" />
        </button>
      )}

      {showList && (
        <div className="absolute inset-x-0 top-full z-[700] mt-1 overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-float)]">
          <ul
            id="map-search-hits"
            role="listbox"
            aria-label="Sökförslag"
            className="max-h-[42vh] overflow-y-auto py-1"
          >
            {hits.length === 0 ? (
              <li className="px-3 py-2.5 text-xs text-muted-foreground">
                {searching || !searched ? "Söker…" : "Inga träffar – prova gatunamn och ort."}
              </li>
            ) : (
              hits.map((hit, index) => (
                <li key={`${hit.lat},${hit.lng},${hit.label}`}>
                  <button
                    type="button"
                    id={`map-search-hit-${index}`}
                    role="option"
                    aria-selected={index === active}
                    // pointerdown hindrar fältet från att tappa fokus innan klicket hinner fram.
                    onPointerDown={(event) => event.preventDefault()}
                    onPointerMove={() => setActive(index)}
                    onClick={() => choose(hit)}
                    className={cn(
                      "flex w-full items-start gap-2 px-3 py-2 text-left",
                      index === active ? "bg-secondary" : "bg-transparent",
                    )}
                  >
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{hit.short}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {hit.label}
                      </span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </form>
  );
}

export function LeafletMap({
  events,
  places,
  selectedId,
  onSelectEvent,
  onSelectPlace,
  showPlaces,
  zoomable,
  searchable,
  initialZoom,
  searchTop,
  bottomInset,
  focus,
  className,
}: {
  events: EventItem[];
  places: Place[];
  selectedId?: string | null;
  onSelectEvent: (event: EventItem) => void;
  onSelectPlace?: (place: Place) => void;
  showPlaces: boolean;
  zoomable: boolean;
  searchable: boolean;
  initialZoom: number;
  /**
   * Tvingad mittpunkt (t.ex. minikartan i ett platsblad). Sätts den här vyn
   * används den i stället för användarens sparade kartvy, och vyn sparas inte.
   */
  focus?: GeoPoint | null | undefined;
  /** Avstånd från kartans överkant till sökfältet – håller undan för filterraden. */
  searchTop: number;
  /** Extra utrymme nedtill (t.ex. bakom en flytande tabbar) för kontroller/credits. */
  bottomInset: number;
  className?: string;
}) {
  const [map, setMap] = useState<L.Map | null>(null);
  // Samma position som avstånden räknas från – visas som en punkt när den finns.
  const { userLocation } = useHander();
  // LeafletMap laddas bara på klienten (dynamisk import i MapCanvas), så vyn kan
  // läsas direkt i första rendern och kartan startar på rätt plats utan att hoppa.
  const savedView = useMemo(() => readMapView(), []);
  const firstEventGeo = events.length === 1 ? geoOf(events[0]!) : null;
  const fallbackCenter = firstEventGeo ?? DEFAULT_MAP_VIEW;
  const view = focus
    ? { lat: focus.lat, lng: focus.lng, zoom: initialZoom }
    : (savedView ?? { lat: fallbackCenter.lat, lng: fallbackCenter.lng, zoom: initialZoom });
  const mapCenter: LatLngExpression = [view.lat, view.lng];
  const eventPlaces = useMemo(
    () => new Set(events.map((event) => normalizePlaceName(event.place))),
    [events],
  );
  const placeItems = useMemo(
    () =>
      showPlaces
        ? places.flatMap((place) => {
            const geo = geoOf(place);
            const type = PLACE_TYPES[place.type];
            if (!geo || !type) return [];
            // Grön när platsen också har event, annars sin egen typfärg – samma
            // färg som platsen har i listan och i sitt blad.
            const color = eventPlaces.has(normalizePlaceName(place.name)) ? BOTH_COLOR : type.color;
            return [{ place, geo, type, color }];
          })
        : [],
    [eventPlaces, places, showPlaces],
  );

  return (
    // isolate + z-0 håller Leaflets egna z-index (panes 400, kontroller 500)
    // innanför kartrutan. Utan det konkurrerade minimapen med sidans modaler,
    // ark och beskrivningspanel och hamnade ovanpå allt.
    <div
      className={cn("relative isolate z-0 h-full w-full", className)}
      style={{ "--map-controls-bottom": `${28 + bottomInset}px` } as React.CSSProperties}
    >
      <MapContainer
        center={mapCenter}
        zoom={view.zoom}
        minZoom={10}
        maxZoom={19}
        scrollWheelZoom={zoomable}
        dragging={zoomable}
        doubleClickZoom={zoomable}
        touchZoom={zoomable}
        zoomControl={false}
        trackResize={false}
        style={{ height: "100%", width: "100%" }}
        className="h-full w-full"
        preferCanvas
      >
        <MapLayers
          events={events}
          places={placeItems}
          selectedId={selectedId}
          onSelectEvent={onSelectEvent}
          onSelectPlace={onSelectPlace}
        />
        <TileLayer
          url={TILE_URL}
          maxZoom={19}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        {userLocation && (
          <>
            {/* Mjuk halo runt punkten så den syns även över täta kluster. */}
            <CircleMarker
              center={[userLocation.lat, userLocation.lng]}
              radius={22}
              interactive={false}
              pathOptions={{
                color: "#2F7DFA",
                weight: 1,
                opacity: 0.3,
                fillColor: "#2F7DFA",
                fillOpacity: 0.12,
              }}
            />
            <CircleMarker
              center={[userLocation.lat, userLocation.lng]}
              radius={7}
              interactive={false}
              pathOptions={{
                color: "#FFFFFF",
                weight: 3,
                opacity: 1,
                fillColor: "#2F7DFA",
                fillOpacity: 1,
              }}
            />
          </>
        )}
        {/* Minikartan är bara en förhandsvisning av platsen – inga kontroller där. */}
        {!focus && <MapControls center={DEFAULT_MAP_VIEW} />}
        <InvalidateMapSize />
        {/* En minikarta med tvingad mittpunkt ska aldrig skriva över den sparade vyn. */}
        {!focus && <MapViewMemory />}
        <MapBridge onReady={setMap} />
      </MapContainer>
      {searchable && map && <MapSearch map={map} top={searchTop} />}
      <span
        className="pointer-events-none absolute right-1 z-[500] rounded bg-white/90 px-1.5 py-0.5 text-[10px] text-slate-700"
        style={{ bottom: 4 + bottomInset }}
      >
        © OpenStreetMap contributors
      </span>
    </div>
  );
}
