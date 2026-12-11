import { Link } from "@tanstack/react-router";
import { Bookmark, CalendarHeart, MapPin, Share2, X } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AvatarStack, CategoryChip, priceLabel } from "@/components/hander/EventBits";
import { MapCanvas } from "@/components/hander/MapCanvas";
import { ShareSheet } from "@/components/hander/ShareSheet";
import {
  CATEGORY_GRADIENT,
  PLACE_TYPES,
  categoryById,
  type EventItem,
  type Place,
} from "@/lib/hander-data";
import { formatDay, useHander } from "@/lib/hander-store";
import { eventTimeLabel } from "@/lib/event-time";
import { useIsLoggedIn } from "@/lib/auth-guard";
import { useDesktop } from "@/lib/use-desktop";
import { cn } from "@/lib/utils";
import { appUrl } from "@/lib/app-url";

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
  // Bladet öppnas alltid i full höjd, så att hela eventet/platsen syns direkt.
  const [expanded, setExpanded] = useState(true);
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
          expanded ? "max-h-[92vh]" : "max-h-[44vh]",
          dragging ? "transition-none" : "transition-[max-height] duration-200",
          split && "sheet-panel--split",
        )}
      >
        {/* Stängknappen ligger till vänster och utanför dragytan, så att ett
            tryck alltid stänger bladet. Bara handtaget i mitten går att dra. */}
        <div className="sticky top-0 z-10 flex items-center gap-2 rounded-t-3xl bg-card/95 px-4 pb-1 pt-3 backdrop-blur">
          <button
            type="button"
            onClick={onClose}
            aria-label="Stäng"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="flex flex-1 justify-center">
            {!desktop && (
              <span
                className="h-1.5 w-10 cursor-grab touch-none rounded-full bg-border active:cursor-grabbing"
                onPointerDown={beginDrag}
                onPointerUp={endDrag}
                onPointerCancel={() => setDragging(false)}
              />
            )}
          </div>
          <span className="h-9 w-9 shrink-0" aria-hidden />
        </div>
        <div className="px-4 pt-2">{children}</div>
      </div>
    </>
  );

  // Bladet portas alltid till body, så att det ligger över både innehållet och
  // bottenmenyn – annars hamnade menyn ovanpå bladet.
  return typeof document !== "undefined" ? createPortal(sheet, document.body) : sheet;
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

export function EventSheet({ event, onClose }: { event: EventItem; onClose: () => void }) {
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

export function PlaceSheet({ place, onClose }: { place: Place; onClose: () => void }) {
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
