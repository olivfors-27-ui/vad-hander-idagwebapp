import type { CategoryId } from "./hander-data";

/**
 * Kategorisering av API-event. Nyckelorden matchas med ordgräns (svenska tecken
 * räknas som ordtecken), så "livet" inte blir musik och "format" inte blir mat.
 * Långa, entydiga ord får matcha som förled ("konserten", "matvandring");
 * korta, generiska ord kräver hela ordet ("dj", "run", "vin").
 */

const LETTERS = "a-zåäö0-9";
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Ordet får inleda ett längre ord: "konsert" matchar "konserten". */
const stem = (words: string[]) =>
  words.map((word) => `(?<![${LETTERS}])${escape(word)}`).join("|");
/** Ordet måste stå för sig självt: "dj" matchar inte "djurskulpturer". */
const whole = (words: string[]) =>
  words.map((word) => `(?<![${LETTERS}])${escape(word)}(?![${LETTERS}])`).join("|");

const RULES: { category: CategoryId; re: RegExp }[] = [
  {
    category: "musik",
    re: new RegExp(
      `${stem(["musik", "konsert", "julkonsert", "jazz", "spelning", "symfoni", "orkester"])}|${whole([
        "opera",
        "operan",
        "dj",
        "live",
      ])}`,
    ),
  },
  {
    category: "fest",
    re: new RegExp(
      `${stem(["klubb", "festival", "fest", "mingel", "disco", "party", "club"])}`,
    ),
  },
  {
    category: "uteliv",
    re: new RegExp(
      `${stem(["uteliv", "afterwork", "cocktail", "vinbar", "ölbar"])}|${whole(["bar", "pub"])}`,
    ),
  },
  {
    category: "sport",
    re: new RegExp(
      `${stem([
        "sport",
        "lopp",
        "basket",
        "fotboll",
        "yoga",
        "träning",
        "wellbeing",
        "padel",
        "golf",
      ])}|${whole(["run", "race", "match", "badminton"])}`,
    ),
  },
  {
    category: "mat",
    re: new RegExp(
      `${stem([
        "food",
        "drink",
        "middag",
        "lunch",
        "restaurant",
        "café",
        "cafe",
        "julbord",
        "mat",
        "öl",
        "vinprovning",
      ])}|${whole(["vin"])}`,
    ),
  },
  {
    category: "student",
    re: new RegExp(
      stem(["student", "campus", "university", "universitet", "föreläsning", "seminar"]),
    ),
  },
  {
    category: "marknad",
    re: new RegExp(stem(["marknad", "loppis", "bakluckeloppis", "julmarknad", "designmarknad", "mässa"])),
  },
  {
    category: "familj",
    re: new RegExp(stem(["familj", "barn", "barnvänlig", "sagostund", "pyssla"])),
  },
  {
    category: "film",
    re: new RegExp(stem(["film", "bio", "dokumentär", "filmvisning"])),
  },
  {
    category: "teater",
    re: new RegExp(
      `${stem(["teater", "musikal", "föreställning", "standup", "revy"])}|${whole(["scen"])}`,
    ),
  },
  {
    category: "shopping",
    re: new RegExp(`${stem(["market", "shopping", "butik", "rea", "antik"])}|${whole(["fair"])}`),
  },
  {
    category: "utomhus",
    re: new RegExp(
      `${stem(["outdoor", "utomhus", "vandring", "kajak", "skärgård", "naturreservat", "bad"])}|${whole([
        "natur",
        "park",
        "parken",
        "strand",
      ])}`,
    ),
  },
  {
    category: "plugg",
    re: new RegExp(
      stem(["plugg", "studie", "studera", "bibliotek", "läxhjälp", "kurs", "workshop"]),
    ),
  },
];

/**
 * Visit Stockholms kategorier är engelska slugs (music, stage-film, ...). Utan
 * den här tabellen klassades nästan allt om från titeln, eftersom nyckelorden
 * bara är svenska. Slugs utan träff (family, guided-tours, ...) är för generiska
 * och avgörs i stället av titeln.
 */
const CATEGORY_BY_SLUG: Record<string, CategoryId> = {
  music: "musik",
  "stage-film": "teater",
  exhibitions: "kultur",
  "eat-drink": "mat",
  sports: "sport",
  fairs: "marknad",
  family: "familj",
  nightlife: "uteliv",
  // "christmas-new-years-eve" är för brett (både julmarknad och vandringar) – titeln avgör.
};

/** Kategori från källans egna slugs, innan titeln behöver gissa. */
export function categoryFromSlugs(slugs: (string | null | undefined)[]): CategoryId | undefined {
  for (const slug of slugs) {
    if (!slug) continue;
    const mapped = CATEGORY_BY_SLUG[slug];
    if (mapped) return mapped;
  }
  return undefined;
}

/** Första kategorin som matchar, eller undefined när texten inte säger något. */
export function categoryFromText(value: string): CategoryId | undefined {
  if (!value) return undefined;
  const text = value.toLowerCase();
  return RULES.find(({ re }) => re.test(text))?.category;
}

/**
 * Titel och plats avgör först; beskrivningen används bara när titeln inte säger
 * något. Beskrivningstexten innehåller ofta lösryckta ord som "musik".
 */
export function categoryForEvent(event: {
  name: string;
  place?: string;
  description?: string;
}): CategoryId {
  return (
    categoryFromText(`${event.name} ${event.place ?? ""}`) ??
    categoryFromText(event.description ?? "") ??
    "kultur"
  );
}

/**
 * Listans kategori fyller bara i när API-texten inte kommit längre än till
 * fallbacken "kultur". Ett julbord på ett museum är mat, inte kultur.
 */
export function resolveCategory(
  apiCategory: CategoryId,
  listCategory: CategoryId | undefined,
): CategoryId {
  return apiCategory === "kultur" && listCategory ? listCategory : apiCategory;
}
