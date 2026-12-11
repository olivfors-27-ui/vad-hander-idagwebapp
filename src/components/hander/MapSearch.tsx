import type { Map as LeafletMap } from "leaflet";
import { MapPin, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { geocode, type GeoHit } from "@/lib/geocode";
import { cn } from "@/lib/utils";

/**
 * Platssökning ovanpå kartan. Renderas som syskon till kartcontainern (inte i
 * Leaflets hörncontainer, som är 0×0 och därför klämde ihop sökfältet) och har
 * därför alltid full bredd. Bara EN sökikon: den vänstra ikonen ÄR knappen som
 * startar sökningen – tidigare fanns både en dekorativ ikon och en separat
 * submit-knapp med samma ikon, vilket gav två förstoringsglas.
 */
export function MapSearch({ map, top }: { map: LeafletMap; top: number }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<GeoHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const skipNextFetch = useRef(false);
  const dismissed = useRef(false);

  const term = query.trim();
  const showList = open && term.length >= 3;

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
