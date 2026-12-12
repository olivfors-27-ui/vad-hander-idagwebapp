/**
 * SEO-hjälp på ett ställe: bas-URL, kanoniska länkar, robots-direktiv och
 * delningsmetadata. Varje sida bygger sin head härifrån, så att titel,
 * beskrivning och kanonisk URL hör till rätt sida i stället för startsidan.
 */

export const SITE_URL = "https://tagalongwith.me";
export const SITE_NAME = "Tagalong";

/** Standardbild för delning. Byt till en 1200x630-bild när en sådan finns. */
export const DEFAULT_OG_IMAGE = "/tagalong-logo.png";

export const ROBOTS_INDEX = "index, follow, max-image-preview:large";
export const ROBOTS_NOINDEX = "noindex, nofollow";

/** Gör en sökväg till en full URL. Fulla URL:er lämnas som de är. */
export function absoluteUrl(path = "/"): string {
  if (!path) return `${SITE_URL}/`;
  if (path.startsWith("http")) return path;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

type SeoInput = {
  title: string;
  description: string;
  /** Sidans sökväg, t.ex. "/karta". Används som kanonisk URL. */
  path: string;
  /** Bild att dela. Relativ sökväg eller full URL. */
  image?: string | undefined;
  /** Sätt true för sidor som inte ska indexeras. */
  noindex?: boolean | undefined;
  /** Eget robots-värde, t.ex. "noindex, follow" när länkarna ska följas ändå. */
  robots?: string | undefined;
  type?: "website" | "article" | undefined;
};

/** Head-objekt med unik titel, beskrivning, kanonisk URL och delningsmetadata. */
export function seoHead({
  title,
  description,
  path,
  image,
  noindex = false,
  robots,
  type = "website",
}: SeoInput) {
  const url = absoluteUrl(path);
  const imageUrl = image ? absoluteUrl(image) : absoluteUrl(DEFAULT_OG_IMAGE);
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { name: "robots", content: robots ?? (noindex ? ROBOTS_NOINDEX : ROBOTS_INDEX) },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:type", content: type },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "sv_SE" },
      { property: "og:image", content: imageUrl },
      { property: "og:image:alt", content: SITE_NAME },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: imageUrl },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

/** Uppdaterar en meta-tagg i dokumentet. Används när datan först finns i webbläsaren. */
export function upsertMeta(attribute: "name" | "property", key: string, content: string): void {
  let tag = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
}

/** Sätter (eller skapar) sidans kanoniska länk. */
export function setCanonical(path: string): void {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    document.head.appendChild(link);
  }
  link.setAttribute("href", absoluteUrl(path));
}

/** Sätter robots-direktivet för sidan. */
export function setRobots(content: string): void {
  upsertMeta("name", "robots", content);
}
