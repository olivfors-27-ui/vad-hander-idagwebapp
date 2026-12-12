// Strukturerad data (schema.org/Event) för en enskild eventsida.
//
// Regler:
// - Bara uppgifter som redan finns på eventet används. Ingen tid, inget pris och
//   ingen plats hittas på.
// - Passerade event får ingen strukturerad data. De ska inte kunna visas som
//   kommande träffar i Google.
// - Saknas sluttid utelämnas endDate. Saknas pris utelämnas offers.

import { ALL_DAY_TIME } from "./event-time";
import type { EventItem } from "./hander-data";
import { absoluteUrl } from "./seo";
import { truncateDescription } from "./text";

/** Dagens datum i svensk tid som YYYY-MM-DD. */
export function todayInStockholm(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(new Date());
}

/** Har eventet redan varit? Datum jämförs som YYYY-MM-DD i svensk tid. */
export function isPastEvent(event: Pick<EventItem, "date">): boolean {
  if (!event.date) return false;
  return event.date < todayInStockholm();
}

/** Starttid som ISO-datum. Heldagsevent får bara datumet, utan påhittad tid. */
function startIso(event: EventItem): string {
  const start = event.start?.trim() ?? "";
  if (!start || start === ALL_DAY_TIME) return event.date;
  return `${event.date}T${start}`;
}

export function buildEventJsonLd(event: EventItem): Record<string, unknown> | null {
  // Privata event hör inte till den publika sökningen.
  if (event.visibility === "private") return null;
  if (!event.date || isPastEvent(event)) return null;

  const url = absoluteUrl(`/event/${event.id}`);
  const start = event.start?.trim() ?? "";
  const end = event.end?.trim() ?? "";
  const hasTime = Boolean(start) && start !== ALL_DAY_TIME;
  const organizerName =
    event.organizerId === "visit-stockholm" ? "Visit Stockholm" : event.organizerName?.trim();
  const priceKnown = event.priceKnown !== false;
  const description = truncateDescription(
    event.description?.trim() || `${event.name} på ${event.place} i Stockholm.`,
    300,
  );

  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.name,
    description,
    startDate: startIso(event),
    ...(hasTime && end ? { endDate: `${event.date}T${end}` } : {}),
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    url,
    ...(event.image ? { image: [event.image] } : {}),
    location: {
      "@type": "Place",
      name: event.place,
      address: {
        "@type": "PostalAddress",
        streetAddress: event.address,
        addressLocality: "Stockholm",
        addressCountry: "SE",
      },
      ...(typeof event.lat === "number" && typeof event.lng === "number"
        ? { geo: { "@type": "GeoCoordinates", latitude: event.lat, longitude: event.lng } }
        : {}),
    },
    ...(organizerName
      ? {
          organizer: {
            "@type": event.organizerId === "visit-stockholm" ? "Organization" : "Person",
            name: organizerName,
          },
        }
      : {}),
    ...(priceKnown
      ? {
          offers: {
            "@type": "Offer",
            price: event.price,
            priceCurrency: "SEK",
            availability: "https://schema.org/InStock",
            url: event.sourceUrl ?? url,
          },
          ...(event.price === 0 ? { isAccessibleForFree: true } : {}),
        }
      : {}),
  };
}

/** Strukturerad data för webbplatsen och organisationen. Ligger på startsidan. */
export function siteJsonLd() {
  const home = absoluteUrl("/");
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${home}#website`,
        name: "Tagalong",
        url: home,
        inLanguage: "sv-SE",
        potentialAction: {
          "@type": "SearchAction",
          target: `${absoluteUrl("/sok")}?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "Organization",
        "@id": `${home}#organization`,
        name: "Tagalong",
        url: home,
        logo: absoluteUrl("/tagalong-logo.png"),
      },
    ],
  };
}
