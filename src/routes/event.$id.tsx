import { createFileRoute, Link, useParams, useRouter } from "@tanstack/react-router";
import { X, Bookmark, Heart, MapPin, Share2, Ticket, Trash2, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/hander/AppShell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ShareSheet, absoluteUrl } from "@/components/hander/ShareSheet";
import { StructuredData } from "@/components/hander/StructuredData";
import {
  Avatar,
  AvatarStack,
  CategoryChip,
  EventCover,
  EventPrice,
  priceLabel,
  SponsoredBadge,
  StockholmApiBadge,
} from "@/components/hander/EventBits";
import { MapCanvas } from "@/components/hander/MapCanvas";
import { useGoCreate } from "@/lib/auth-guard";
import { useProfile } from "@/lib/auth";
import { describeDbError } from "@/lib/db-error";
import { recordEventView } from "@/lib/event-views";
import { eventTimeLabel, eventTimeNote, longDateLabel } from "@/lib/event-time";
import { CATEGORY_GRADIENT, ME, isStockholmApiEvent, userById } from "@/lib/hander-data";
import { formatDay, useHander } from "@/lib/hander-store";
import { buildEventJsonLd, isPastEvent } from "@/lib/event-jsonld";
import { ROBOTS_INDEX, setCanonical, setRobots, seoHead, upsertMeta } from "@/lib/seo";
import { truncateDescription } from "@/lib/text";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/event/$id")({
  // Eventets id finns i URL:en, så kanonisk URL kan sättas direkt. Titel och
  // beskrivning fylls på med eventets egna uppgifter så snart de är hämtade.
  head: ({ params }) =>
    seoHead({
      title: "Evenemang i Stockholm – Tagalong",
      description:
        "Tid, plats, pris och beskrivning för evenemanget i Stockholm. Se vad som händer och vilka som är intresserade.",
      path: `/event/${params.id}`,
    }),
  component: EventPage,
});

function EventPage() {
  const { id } = useParams({ from: "/event/$id" });
  const store = useHander();
  // UI-guard: "Planera med kompisar" kräver inloggning.
  const { go: goCreate } = useGoCreate();
  const router = useRouter();
  const [shareOpen, setShareOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const event = store.events.find((e) => e.id === id);
  const closeEvent = () => {
    if (router.history.canGoBack()) router.history.back();
    else void router.navigate({ to: "/" });
  };
  // Arrangörens riktiga profil. Eventet sparar organizerName, men äldre event
  // och inbjudningar kan sakna det – då hämtas namnet från profiles (publikt
  // läsbar enligt RLS) i stället för att falla tillbaka på "Okänd användare".
  const organizerProfile = useProfile(event?.organizerId);

  // En person räknas en gång per event – databasen dedupliserar på besökare,
  // så en omrendering eller en ny sidladdning ändrar aldrig siffran.
  const eventId = event?.id;
  useEffect(() => {
    if (!eventId) return;
    void recordEventView(eventId);
  }, [eventId]);

  // Delade länkar ska visa eventets namn och tid, inte en generisk titel.
  useEffect(() => {
    if (!event) return;
    // Fast datum i stället för "Idag": titeln ska vara rätt även nästa vecka.
    const day = longDateLabel(event.date);
    const title = `${event.name} – ${day} – Tagalong`;
    const description = truncateDescription(
      `${day} ${eventTimeLabel(event)} · ${event.place}. ${event.description}`,
      160,
    );
    document.title = title;
    upsertMeta("name", "description", description);
    upsertMeta("property", "og:title", title);
    upsertMeta("property", "og:description", description);
    upsertMeta("name", "twitter:title", title);
    upsertMeta("name", "twitter:description", description);
    if (event.image) {
      upsertMeta("property", "og:image", event.image);
      upsertMeta("name", "twitter:image", event.image);
    }
    setCanonical(`/event/${event.id}`);
    // Ett passerat event ska inte ligga kvar som en aktuell träff i Google.
    setRobots(isPastEvent(event) ? "noindex, follow" : ROBOTS_INDEX);
  }, [event]);

  // Esc stänger eventvyn, på samma sätt som krysset.
  useEffect(() => {
    const onKey = (keyboard: KeyboardEvent) => {
      if (keyboard.key === "Escape") {
        if (router.history.canGoBack()) router.history.back();
        else void router.navigate({ to: "/" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  if (!event) {
    // Medan Visit Stockholm-data laddas är eventet inte "borta" – det finns bara
    // inte i minnet än. Då visas en laddningsvy i stället för felmeddelandet, så
    // att delade länkar till event fungerar även vid en direkt laddning.
    if (store.apiLoading) {
      return (
        <AppShell title="Event" subtitle="Laddar event…">
          <div className="space-y-4 p-4">
            <div className="h-56 animate-pulse rounded-3xl bg-secondary" />
            <div className="h-6 w-2/3 animate-pulse rounded-full bg-secondary" />
            <div className="grid grid-cols-2 gap-2">
              <div className="h-20 animate-pulse rounded-2xl bg-secondary" />
              <div className="h-20 animate-pulse rounded-2xl bg-secondary" />
            </div>
            <div className="h-24 animate-pulse rounded-2xl bg-secondary" />
          </div>
        </AppShell>
      );
    }
    return (
      <AppShell title="Event">
        <div className="p-8 text-center text-sm text-muted-foreground">
          Eventet finns inte längre.
          <div className="mt-4">
            <Link to="/" className="font-bold text-primary">
              Till Upptäck
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const organizerName = event.organizerName?.trim() || organizerProfile?.name;
  const organizer =
    event.organizerId === "visit-stockholm"
      ? {
          ...userById(ME),
          name: "Visit Stockholm",
          username: "@visitstockholm",
          bio: "Officiell eventdata från Visit Stockholm.",
          verified: true as const,
        }
      : userById(event.organizerId, organizerName);
  // Profilens användarnamn om det finns – annars blir länken "@okand" och leder
  // till en tom profilsida. Då visas arrangören utan länk i stället.
  const organizerUsername =
    event.organizerId === "visit-stockholm"
      ? "@visitstockholm"
      : organizerProfile?.username
        ? `@${organizerProfile.username}`
        : null;
  const follows = store.followingInterested(event);
  const isInterested = store.interested.includes(event.id);
  const isSaved = store.saved.includes(event.id);
  const isOwner = Boolean(store.account) && event.organizerId === store.me;
  // Strukturerad data för sökresultaten. Null för passerade och privata event.
  const jsonLd = buildEventJsonLd(event);

  const removeEvent = async () => {
    setDeleting(true);
    try {
      await store.deleteEvent(event.id);
      toast.success("Eventet har tagits bort");
      void router.navigate({ to: "/profil" });
    } catch (error) {
      console.error("Could not delete event", error);
      toast.error(describeDbError(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell title="Event" subtitle="Eventdetaljer" hideNav titleAs="p">
      <div className="event-detail">
        <StructuredData id="event-jsonld" data={jsonLd} />
        <div className="event-detail-closebar sticky top-0 z-30 flex items-center justify-between px-4 pt-3">
          <button
            type="button"
            onClick={closeEvent}
            className="event-detail-close !w-auto gap-1.5 !px-3.5"
            aria-label="Stäng eventet"
          >
            <X className="h-5 w-5" />
            <span className="text-xs font-bold">Stäng</span>
          </button>
          {(event.sponsored || event.promoted) && (
            <SponsoredBadge tone="onMedia" className="max-w-[45%]" />
          )}
        </div>

        <div className="event-detail-hero event-page relative">
          <EventCover event={event} className="-mt-14 h-36" big />
        </div>

        <div className="event-detail-body event-page space-y-5 p-4 pb-40">
          <div>
            {event.status !== "approved" && (
              <span
                className={cn(
                  "mb-2 inline-block rounded-full px-3 py-1 text-[11px] font-bold uppercase",
                  event.status === "pending"
                    ? "bg-warning text-warning-foreground"
                    : "bg-destructive text-destructive-foreground",
                )}
              >
                {event.status === "pending" ? "Under granskning" : "Avvisad"}
              </span>
            )}
            <h1 className="font-display text-2xl font-bold">{event.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <CategoryChip category={event.category} />
              {event.visibility === "private" && (
                <span className="rounded-full bg-foreground px-2 py-0.5 text-[11px] font-bold text-background">
                  Privat
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-secondary/70 p-3">
              <p className="text-[11px] font-bold uppercase text-muted-foreground">När</p>
              <p className="text-sm font-bold">{formatDay(event.date)}</p>
              <p className="text-sm">{eventTimeLabel(event)}</p>
              {eventTimeNote(event) && (
                <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                  {eventTimeNote(event)}
                </p>
              )}
            </div>
            <div className="rounded-2xl bg-secondary/70 p-3">
              <p className="text-[11px] font-bold uppercase text-muted-foreground">Pris</p>
              <p className="text-sm font-bold text-primary">
                {event.sourceUrl ? (
                  <a
                    href={event.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2"
                  >
                    <EventPrice event={event} fallback="Ej angivet" />
                  </a>
                ) : (
                  <EventPrice event={event} fallback="—" />
                )}
              </p>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Ticket className="h-3 w-3" /> Priset kan variera
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-border p-3">
            <p className="flex items-center gap-2 text-sm font-bold">
              <MapPin className="h-4 w-4 text-primary" /> {event.place}
            </p>
            <p className="ml-6 text-xs text-muted-foreground">
              {event.address} · {event.distance} km bort
            </p>
            {isStockholmApiEvent(event) && <StockholmApiBadge className="ml-6 mt-2" />}
            <div className="mt-3 h-32 overflow-hidden rounded-xl">
              <MapCanvas events={[event]} places={[]} showPlaces={false} onSelectEvent={() => {}} />
            </div>
          </div>

          <p className="text-sm leading-relaxed text-foreground/90">
            {truncateDescription(event.description)}
          </p>
          {event.sourceUrl && (
            <a
              href={event.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex text-xs font-bold text-primary underline underline-offset-2"
            >
              Läs mer hos arrangören
            </a>
          )}

          <p className="rounded-2xl bg-accent/50 px-4 py-3 text-xs text-muted-foreground">
            <span className="font-bold text-accent-foreground">Sugen?</span> Tryck ”Planera med
            kompisar” här nedanför – du får en länk att skicka i gruppchatten där alla svarar utan
            appen.
          </p>

          {organizerUsername ? (
            <Link
              to="/anvandare/$username"
              params={{ username: organizerUsername.replace("@", "") }}
              className="flex items-center gap-3 rounded-2xl border border-border p-3"
            >
              <Avatar user={organizer} size={40} />
              <div className="flex-1">
                <p className="text-sm font-bold">
                  {organizer.name} {organizer.verified && "✔️"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Arrangör · {organizer.followers} följare
                </p>
              </div>
              <span className="text-xs font-bold text-primary">Visa profil</span>
            </Link>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-border p-3">
              <Avatar user={organizer} size={40} />
              <div className="flex-1">
                <p className="text-sm font-bold">
                  {organizer.name} {organizer.verified && "✔️"}
                </p>
                <p className="text-xs text-muted-foreground">Arrangör</p>
              </div>
            </div>
          )}

          {event.visibility === "public" && (
            <div className="space-y-2 rounded-2xl bg-accent/50 p-4">
              <p className="flex items-center gap-2 text-sm font-bold">
                <Users className="h-4 w-4 text-primary" />
                {store.interestedCount(event)}{" "}
                {store.interestedCount(event) === 1 ? "person är" : "personer är"} intresserade
              </p>
              <AvatarStack ids={event.interested} max={6} />
              <div className="border-t border-border/60 pt-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Personer du följer
                </p>
                {follows.length ? (
                  <div className="mt-1 flex items-center gap-2">
                    <AvatarStack ids={follows} />
                    <p className="text-sm">
                      {follows.length} {follows.length === 1 ? "person" : "personer"} du följer är
                      intresserade.
                    </p>
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Ingen du följer har anmält intresse än.
                  </p>
                )}
              </div>
            </div>
          )}

          {event.visibility === "private" && (
            <Link
              to="/privat/$id"
              params={{ id: event.id }}
              className="block rounded-2xl bg-secondary p-4 text-sm font-bold"
            >
              Hantera gästlista & inbjudningslänk →
            </Link>
          )}

          {isOwner && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  type="button"
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-destructive/40 bg-card px-4 py-3 text-sm font-bold text-destructive"
                >
                  <Trash2 className="h-4 w-4" /> Ta bort event
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Ta bort eventet?</AlertDialogTitle>
                  <AlertDialogDescription>
                    ”{event.name}” tas bort för alla. Deltagare, gästsvar och inbjudningar raderas
                    också. Det går inte att ångra.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={deleting}>Avbryt</AlertDialogCancel>
                  <AlertDialogAction
                    disabled={deleting}
                    onClick={(e) => {
                      e.preventDefault();
                      void removeEvent();
                    }}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    {deleting ? "Tar bort…" : "Ta bort event"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      {/* En rad åtgärder längst ned: tar lite plats så att eventet syns direkt. */}
      <div className="event-actions-dock fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-md items-center gap-2 border-t border-border bg-background/95 p-3 pb-[calc(env(safe-area-inset-bottom)+12px)] backdrop-blur-md">
        <button
          type="button"
          onClick={() => {
            store.track(event.id, "plans");
            goCreate();
          }}
          className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-3 py-3 text-sm font-bold text-primary-foreground shadow-[var(--shadow-pin)]"
        >
          <Users className="h-4 w-4 shrink-0" />
          <span className="truncate">Planera med kompisar</span>
        </button>
        <button
          type="button"
          aria-label={isInterested ? "Intresserad" : "Intresserad?"}
          aria-pressed={isInterested}
          onClick={() => store.toggleInterested(event.id)}
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl",
            isInterested
              ? "bg-accent text-accent-foreground"
              : "bg-secondary text-secondary-foreground",
          )}
        >
          <Heart className={cn("h-5 w-5", isInterested && "fill-current")} />
        </button>
        <button
          type="button"
          aria-label="Spara"
          aria-pressed={isSaved}
          onClick={() => store.toggleSaved(event.id)}
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl",
            isSaved ? "bg-accent text-accent-foreground" : "bg-secondary text-secondary-foreground",
          )}
        >
          <Bookmark className={cn("h-5 w-5", isSaved && "fill-current")} />
        </button>
        <button
          type="button"
          aria-label="Dela"
          onClick={() => {
            store.track(event.id, "shares");
            setShareOpen(true);
          }}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-secondary text-secondary-foreground"
        >
          <Share2 className="h-5 w-5" />
        </button>
      </div>

      <ShareSheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        preview={{
          tagline: "Kolla in det här! 👀",
          title: event.name,
          emoji: "📍",
          gradient: CATEGORY_GRADIENT[event.category],
          meta: `${formatDay(event.date)} ${eventTimeLabel(event)} · ${event.place}`,
          cta: "Tryck för att se eventet i Tagalong.",
          image: event.image,
          url: absoluteUrl(`/event/${event.id}`),
          displayUrl: absoluteUrl(`/event/${event.id}`),
          shareText: `Kolla in ${event.name} – ${formatDay(event.date)} ${eventTimeLabel(event)} på ${event.place}!`,
        }}
      />
    </AppShell>
  );
}
