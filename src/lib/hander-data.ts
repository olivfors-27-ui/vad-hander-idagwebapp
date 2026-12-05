// Mock data för Tagalong-prototypen. All data är fiktiv.

import { CURATED_PLACES } from "./curated-places";

export type CategoryId =
  | "musik"
  | "fest"
  | "uteliv"
  | "student"
  | "sport"
  | "mat"
  | "kultur"
  | "film"
  | "teater"
  | "marknad"
  | "familj"
  | "shopping"
  | "plugg"
  | "utomhus"
  | "ovrigt";

export type Category = {
  id: CategoryId;
  label: string;
  emoji: string;
};

export const CATEGORIES: Category[] = [
  { id: "musik", label: "Musik", emoji: "🎵" },
  { id: "fest", label: "Fest", emoji: "🎉" },
  { id: "uteliv", label: "Uteliv", emoji: "🍸" },
  { id: "student", label: "Student", emoji: "🎓" },
  { id: "sport", label: "Sport", emoji: "🏀" },
  { id: "mat", label: "Mat", emoji: "🍔" },
  { id: "kultur", label: "Kultur", emoji: "🎨" },
  { id: "film", label: "Film", emoji: "🎬" },
  { id: "teater", label: "Teater", emoji: "🎭" },
  { id: "marknad", label: "Marknad", emoji: "🧺" },
  { id: "familj", label: "Familj", emoji: "👧" },
  { id: "shopping", label: "Shopping", emoji: "🛍" },
  { id: "plugg", label: "Plugg", emoji: "📚" },
  { id: "utomhus", label: "Utomhus", emoji: "🌳" },
  { id: "ovrigt", label: "Övrigt", emoji: "✨" },
];

export const categoryById = (id: CategoryId): Category =>
  CATEGORIES.find((c) => c.id === id) ?? (CATEGORIES[CATEGORIES.length - 1] as Category);

export type PlaceType =
  | "cafe"
  | "forening"
  | "gym"
  | "restaurang"
  | "scen"
  | "plugg"
  | "sport"
  | "karaoke"
  | "klattring"
  | "hoghojd"
  | "escape"
  | "gokart"
  | "keramik"
  | "bad"
  | "utsikt"
  | "gomd"
  | "museum"
  | "park"
  | "sevardhet";

export const PLACE_TYPES: Record<PlaceType, { label: string; emoji: string; color: string }> = {
  cafe: { label: "Café", emoji: "☕️", color: "#B45309" },
  forening: { label: "Studentförening", emoji: "🏛", color: "#7C3AED" },
  gym: { label: "Gym", emoji: "🏋️", color: "#0F766E" },
  restaurang: { label: "Restaurang", emoji: "🍽", color: "#B91C1C" },
  scen: { label: "Scen", emoji: "🎤", color: "#DB2777" },
  plugg: { label: "Pluggplats", emoji: "📖", color: "#2563EB" },
  sport: { label: "Sportanläggning", emoji: "⚽️", color: "#15803D" },
  karaoke: { label: "Karaoke", emoji: "🎙", color: "#DB2777" },
  klattring: { label: "Klättring", emoji: "🧗", color: "#EA580C" },
  hoghojd: { label: "Höghöjdsbana", emoji: "🌲", color: "#166534" },
  escape: { label: "Escape room", emoji: "🗝", color: "#4338CA" },
  gokart: { label: "Gokart", emoji: "🏎", color: "#DC2626" },
  keramik: { label: "Keramikstudio", emoji: "🏺", color: "#A16207" },
  bad: { label: "Badplats", emoji: "🏊", color: "#0284C7" },
  utsikt: { label: "Utsiktsplats", emoji: "🌅", color: "#C2410C" },
  gomd: { label: "Gömd pärla", emoji: "💎", color: "#0891B2" },
  museum: { label: "Museum", emoji: "🏛", color: "#9A3412" },
  park: { label: "Park", emoji: "🌳", color: "#3F6212" },
  sevardhet: { label: "Sevärdhet", emoji: "📍", color: "#B45309" },
};

/** Permanenta upptäckter – det som inte är vanliga caféer/restauranger. */
export const DISCOVERY_TYPES: PlaceType[] = [
  "karaoke",
  "klattring",
  "hoghojd",
  "escape",
  "gokart",
  "keramik",
  "bad",
  "utsikt",
  "gomd",
];

export type User = {
  id: string;
  name: string;
  username: string;
  bio: string;
  avatar: string; // emoji
  color: string; // hsl-ish token color
  followers: number;
  following: number;
  organizer?: boolean | undefined;
  verified?: boolean | undefined;
};

export type EventStatus = "pending" | "approved" | "rejected";
export type Visibility = "public" | "private";
export type InviteStatus = "invited" | "accepted" | "maybe" | "declined";

export type EventItem = {
  id: string;
  name: string;
  category: CategoryId;
  date: string; // YYYY-MM-DD
  start: string; // HH:MM
  end: string; // HH:MM
  place: string;
  address: string;
  price: number; // 0 = gratis
  /** Om priset faktiskt bekräftats av källan; saknas för äldre lokal data. */
  priceKnown?: boolean | undefined;
  description: string;
  /** Egen omslagsbild (data-URL eller länk). Saknas den används kategorins gradient. */
  image?: string | undefined;
  /** Extern källa, exempelvis Visit Stockholms arrangörslänk. */
  sourceUrl?: string | undefined;
  /**
   * Källa stämplad vid inläsning: appens eget event, externt API-event eller
   * kuraterat API-event. Sätts av withFeedSource så renderingen slipper räkna.
   */
  feedSource?: "app" | "api" | "curated" | undefined;
  organizerId: string;
  /** När eventet publicerades, om källan har en tidsstämpel. */
  createdAt?: string | undefined;
  /**
   * Arrangörens visningsnamn från det inloggade kontot som skapade eventet.
   * Visas som "inbjudare"/arrangör – fylls alltid i vid skapande så att
   * ingen inbjudan någonsin visar "Okänd" för en riktig användare.
   */
  organizerName?: string | undefined;
  interested: string[]; // user ids
  visibility: Visibility;
  status: EventStatus;
  rejectionReason?: string | undefined;
  /** Betald sponsringsplacering. Kräver godkänt event och sparas i databasen. */
  sponsored?: boolean | undefined;
  /** Äldre fält för sponsrad placering – speglas från `sponsored`. */
  promoted?: boolean | undefined;
  reported?: number | undefined;
  /** Geokodad position. Saknas den får eventet ingen nål på kartan. */
  lat?: number | undefined;
  lng?: number | undefined;
  distance: number; // km
  inviteCode?: string | undefined;
  invites?:
    | {
        userId: string;
        status: InviteStatus;
        name?: string | undefined;
        /** Vad gästen angav för intressen – syns för alla som är med. */
        interests?: string[] | undefined;
      }[]
    | undefined;
  /** Antal deltagare (kommer + kanske) på ett privat event. */
  guestCount?: number | undefined;
};

export const STOCKHOLM_API_ORGANIZER = "visit-stockholm";

/** True för event som kommer från Stockholms stads event-API. */
export const isStockholmApiEvent = (event: Pick<EventItem, "organizerId">) =>
  event.organizerId === STOCKHOLM_API_ORGANIZER;

export type PlacePhoto = {
  src: string;
  /** Fotograf/upphovsperson – måste visas när bilden är fri men villkorad. */
  credit?: string | undefined;
  /** Filens beskrivningssida där licensen står. */
  page?: string | undefined;
  /** Licensnamn, t.ex. "CC BY-SA 4.0". */
  license?: string | undefined;
};

export type Place = {
  id: string;
  name: string;
  type: PlaceType;
  description: string;
  address: string;
  lat?: number | undefined;
  lng?: number | undefined;
  distance: number;
  /** Öppettider, t.ex. "12–23" */
  open: string;
  /** Prisbild, t.ex. "från 195 kr/person" */
  price?: string | undefined;
  /** Telefon, mejl eller webbadress */
  contact?: string | undefined;
  link?: string | undefined;
  /** Förhandsbild, från platsens egen sajt eller Wikimedia. */
  image?: PlacePhoto | undefined;
  /** Status för användarförslag: godkända platser visas på kartan */
  status?: EventStatus | undefined;
  suggestedBy?: string | undefined;
};

const pad = (n: number) => String(n).padStart(2, "0");
export const toISODate = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const base = new Date();
base.setHours(12, 0, 0, 0);
const dayOffset = (n: number) => {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};

export const TODAY = dayOffset(0);
export const TOMORROW = dayOffset(1);

/** Nästa lördag och söndag (helg). */
export function weekendDates(): string[] {
  const out: string[] = [];
  for (let i = 0; i < 8; i++) {
    const d = new Date(base);
    d.setDate(d.getDate() + i);
    const day = d.getDay();
    if (day === 6 || day === 0) out.push(toISODate(d));
  }
  return out.slice(0, 2);
}

/** Ingen demodata: en ny användare börjar helt tomt. Kontakter skapas via riktiga konton. */
export const USERS: User[] = [];

const UNKNOWN_USER: User = {
  id: "unknown",
  name: "Okänd användare",
  username: "@okand",
  bio: "",
  avatar: "👤",
  color: "#8C7A6B",
  followers: 0,
  following: 0,
};

/** Slå upp användare; okända id:n (t.ex. riktiga konton) får en neutral fallback. */
export const userById = (id: string, displayName?: string): User => {
  if (!id || id === ME) {
    return { ...UNKNOWN_USER, id: ME, name: displayName ?? "Okänd användare" };
  }
  const match = USERS.find((u) => u.id === id);
  if (match) return match;
  return {
    ...UNKNOWN_USER,
    id,
    name: displayName ?? UNKNOWN_USER.name,
    avatar: displayName ? "🧑" : UNKNOWN_USER.avatar,
  };
};
export const ME = "me";
/** Ingen följs från start. */
export const INITIAL_FOLLOWING: string[] = [];

/** Ingen demodata: events skapas av riktiga användare eller hämtas från riktiga källor. */
export const EVENTS: EventItem[] = [];

/**
 * Fasta platser: den kuraterade listan, geokodad till riktiga koordinater.
 * Användarförslag läggs till ovanpå i storen.
 */
export const PLACES: Place[] = CURATED_PLACES;

/** Startvy för kartan (Stockholm) tills användarens position är känd. */
export const MAP_CENTER = { lat: 59.3293, lng: 18.0686 };

/** Har objektet giltiga geografiska koordinater? Endast då får det en nål. */
export const hasGeo = (item: { lat?: number | undefined; lng?: number | undefined }): boolean =>
  typeof item.lat === "number" &&
  typeof item.lng === "number" &&
  Number.isFinite(item.lat) &&
  Number.isFinite(item.lng);

/** Koordinater för ett event/en plats. Returnerar null utan giltig geokodning. */
export const geoOf = (item: { lat?: number | undefined; lng?: number | undefined }) =>
  hasGeo(item) ? { lat: item.lat as number, lng: item.lng as number } : null;

/**
 * Kommuner i Storstockholm. Sökresultaten ska hålla sig till Stockholmsområdet
 * i stället för att blanda in resten av landet.
 */
export const STOCKHOLM_METRO_MUNICIPALITIES = [
  "stockholm",
  "solna",
  "sundbyberg",
  "nacka",
  "danderyd",
  "täby",
  "huddinge",
  "järfälla",
  "sollentuna",
  "upplands väsby",
  "tyresö",
  "värmdö",
  "lidingö",
  "botkyrka",
  "haninge",
  "norr tälje",
  "norrälje",
  "sigtuna",
  "vallentuna",
  "österåker",
  "ekerö",
  "salem",
  "nynäshamn",
  "vaxholm",
  "södertälje",
  "nykvarn",
  "stockholms län",
] as const;

/** Postnummer i Stockholms län börjar på 1 (100–199). */
const STOCKHOLM_POSTCODE = /(?:^|\D)1\d{2}\s?\d{2}(?:\D|$)/;

/** Städer utanför Storstockholm som aldrig ska dyka upp i sökningen. */
const NON_METRO_CITIES = [
  "göteborg",
  "malmö",
  "uppsala",
  "västerås",
  "örebro",
  "linköping",
  "helsingborg",
  "jönköping",
  "norrköping",
  "lund",
  "umeå",
  "gävle",
  "borås",
  "karlstad",
  "visby",
] as const;

/** Grov avgränsning för Storstockholm, används när eventet har koordinater. */
const STOCKHOLM_METRO_BOUNDS = {
  minLat: 58.72,
  maxLat: 60.2,
  minLng: 17.0,
  maxLng: 19.5,
} as const;

/**
 * Ligger platsen i Stockholmsområdet? Koordinater används först när de finns;
 * annars avgör ort-/adresstexten. Går orten inte att avgöra behålls posten –
 * hellre än att dölja ett Stockholms-event som bara har ett gatunamn.
 */
export function isStockholmMetroArea(input: {
  place?: string | undefined;
  address?: string | undefined;
  lat?: number | undefined;
  lng?: number | undefined;
}): boolean {
  if (typeof input.lat === "number" && typeof input.lng === "number") {
    return (
      input.lat >= STOCKHOLM_METRO_BOUNDS.minLat &&
      input.lat <= STOCKHOLM_METRO_BOUNDS.maxLat &&
      input.lng >= STOCKHOLM_METRO_BOUNDS.minLng &&
      input.lng <= STOCKHOLM_METRO_BOUNDS.maxLng
    );
  }
  const text = `${input.place ?? ""} ${input.address ?? ""}`.trim().toLowerCase();
  if (!text) return true;
  if (NON_METRO_CITIES.some((city) => text.includes(city))) return false;
  if (STOCKHOLM_METRO_MUNICIPALITIES.some((municipality) => text.includes(municipality))) {
    return true;
  }
  return true;
}

export const isStockholmMetroEvent = (event: EventItem): boolean =>
  isStockholmMetroArea({
    place: event.place,
    address: event.address,
    lat: event.lat,
    lng: event.lng,
  });

/**
 * Platser kräver positiva bevis på Storstockholm: antingen koordinater inom
 * området, eller en adress med Stockholmskommun/pendningskommun eller ett
 * postnummer i serien 1xx. Tidigare behölls allt vars ort var okänd, vilket
 * gjorde att platser från hela Sverige dök upp i sökningen.
 */
export const isStockholmMetroPlace = (place: Place): boolean => {
  if (hasGeo(place)) {
    return isStockholmMetroArea({ lat: place.lat, lng: place.lng });
  }
  const text = `${place.name} ${place.address}`.toLowerCase();
  if (!text.trim()) return false;
  if (NON_METRO_CITIES.some((city) => text.includes(city))) return false;
  if (STOCKHOLM_METRO_MUNICIPALITIES.some((municipality) => text.includes(municipality))) {
    return true;
  }
  return STOCKHOLM_POSTCODE.test(text);
};

export type Notification = {
  id: string;
  kind: "nearby" | "follow" | "reminder" | "social" | "plan" | "system";
  text: string;
  time: string;
  eventId?: string | undefined;
};

/** Ingen mockad notisdata. */
export const NOTIFICATIONS: Notification[] = [];

export type FeedItem = {
  id: string;
  userId?: string | undefined;
  text: string;
  time: string;
  eventId?: string | undefined;
};

/** Ingen mockad flödesdata. */
export const FEED: FeedItem[] = [];

/** Solid färg per kategori – används bl.a. för kartpins. */
export const CATEGORY_COLOR: Record<CategoryId, string> = {
  musik: "#D4A017", // guld
  fest: "#E66A9B", // rosa
  uteliv: "#C2410C", // bränd orange
  student: "#3157C8", // blå
  sport: "#E4473D", // röd
  mat: "#278A52", // grön
  kultur: "#7938B8", // lila
  film: "#7A3BB5", // violett
  teater: "#B23A48", // vinröd
  marknad: "#8A6D3B", // mässing
  familj: "#2F8F83", // teal
  shopping: "#737780", // grå
  plugg: "#E87524", // orange
  utomhus: "#62BDEB", // ljusblå
  ovrigt: "#242424", // svart
};

/** Färgtema per kategori för omslagsbilder. */
export const CATEGORY_GRADIENT: Record<CategoryId, string> = {
  musik: "linear-gradient(135deg,#E57657,#EAB24F)",
  fest: "linear-gradient(135deg,#E45048,#E7A057)",
  uteliv: "linear-gradient(135deg,#C2410C,#E45048)",
  student: "linear-gradient(135deg,#E7A057,#EAB24F)",
  sport: "linear-gradient(135deg,#627BD8,#627BD8)",
  mat: "linear-gradient(135deg,#E57657,#EAB24F)",
  kultur: "linear-gradient(135deg,#465BC4,#E57657)",
  film: "linear-gradient(135deg,#7A3BB5,#E45048)",
  teater: "linear-gradient(135deg,#B23A48,#E7A057)",
  marknad: "linear-gradient(135deg,#8A6D3B,#EAB24F)",
  familj: "linear-gradient(135deg,#2F8F83,#627BD8)",
  shopping: "linear-gradient(135deg,#627BD8,#D7DDF5)",
  plugg: "linear-gradient(135deg,#465BC4,#D7DDF5)",
  utomhus: "linear-gradient(135deg,#627BD8,#D7DDF5)",
  ovrigt: "linear-gradient(135deg,#E57657,#F7E5D5)",
};

/** Kort dagsetikett, t.ex. "Idag", "Imorgon", "fre 29 aug". */
export function formatShortDay(date: string): string {
  if (date === TODAY) return "Idag";
  if (date === TOMORROW) return "Imorgon";
  const d = new Date(date + "T12:00:00");
  return d.toLocaleDateString("sv-SE", { weekday: "short", day: "numeric", month: "short" });
}

// ---------- Statistik för arrangörer ----------

export type StatKey = "views" | "clicks" | "saves" | "interested" | "shares" | "plans";

export type EventStats = Record<StatKey, number>;

export const STAT_LABELS: Record<StatKey, string> = {
  // Räknas i databasen (public.event_views): en person räknas en gång per event,
  // oavsett hur många gånger eventet öppnas.
  views: "Unika besökare",
  clicks: "Klick",
  saves: "Sparningar",
  interested: "Intresserade",
  shares: "Delningar",
  plans: "Planer skapade",
};

const hashString = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100000;
  return h;
};

/**
 * Basstatistik för arrangörspanelen. Visningar är alltid 0 här: de räknas som
 * unika besökare i databasen och får aldrig påhittade värden.
 */
export function baseStats(e: EventItem): EventStats {
  const h = hashString(e.id);
  const interest = e.interested.length;
  return {
    views: 0,
    clicks: Math.round(interest * 2.4) + (h % 9),
    saves: interest + (h % 5),
    interested: interest,
    shares: Math.round(interest / 2) + (h % 3),
    plans: Math.max(0, Math.round(interest / 2) + (h % 3) - 1),
  };
}
