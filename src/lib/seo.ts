import type { Metadata } from "next";
import { ENGLISH_APP_NAME } from "@/i18n/app-name";
import { DEFAULT_LOCALE, HTML_LANG, LOCALES, type Locale } from "@/i18n/locales";
import type { Culture } from "@/lib/data/schema";
import type { War } from "@/lib/data/war-schema";
import { warOuter } from "@/lib/data/wars";
import { OG_CONTENT_TYPE, OG_SIZE } from "@/lib/og/theme";
import { formatYear } from "@/lib/years";
import zhCommon from "../../messages/zh/common.json";

// One env var, one fallback, used everywhere a full URL is needed
// (metadataBase, sitemap, robots). No trailing slash.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://whowaswhen.com").replace(/\/+$/, "");

/** Site-relative path for a page: "" (home) | "timeline" | "credits" | "c/shang" | "wars" | "country/mx" | "war/korean-war". */
export type SeoPath = "" | "timeline" | "credits" | `c/${string}` | "wars" | `country/${string}` | `war/${string}`;

/** Every page's URL, matching next.config's trailingSlash: true. */
export function localePath(locale: Locale, path: SeoPath): string {
  return path ? `/${locale}/${path}/` : `/${locale}/`;
}

export function absoluteUrl(pathname: string): string {
  return `${SITE_URL}${pathname}`;
}

/**
 * x-default: the home page's is "/", the language chooser x-default was
 * designed for; any other page's is its DEFAULT_LOCALE version, which every
 * page has.
 */
export function xDefaultPath(path: SeoPath): string {
  return path ? localePath(DEFAULT_LOCALE, path) : "/";
}

/**
 * `alternates` for generateMetadata: canonical plus every locale's version of
 * the same page (hreflang), reciprocal by construction since every version
 * calls this with the same set of locales. `locales` narrows that set for a
 * page the review gate keeps out of some languages.
 */
export function pageAlternates(
  locale: Locale,
  path: SeoPath,
  locales: readonly Locale[] = LOCALES,
): { canonical: string; languages: Record<string, string> } {
  const languages: Record<string, string> = {};
  for (const l of locales) languages[HTML_LANG[l]] = localePath(l, path);
  languages["x-default"] = xDefaultPath(path);
  return { canonical: localePath(locale, path), languages };
}

/**
 * `openGraph` for generateMetadata, naming the segment's share image so its
 * alt text can be in the page's language: an opengraph-image file's `alt`
 * export is one string for every locale. Next adds the file's own image only
 * when the segment names none, and a segment's openGraph replaces its
 * parent's rather than merging, so this carries the shared fields as well.
 * `locales` narrows og:locale:alternate as it does pageAlternates.
 */
export function openGraph(
  locale: Locale,
  siteName: string,
  image: { path: SeoPath; alt: string },
  locales: readonly Locale[] = LOCALES,
): NonNullable<Metadata["openGraph"]> {
  return {
    siteName,
    locale: HTML_LANG[locale],
    alternateLocale: locales.filter((l) => l !== locale).map((l) => HTML_LANG[l]),
    type: "website",
    images: [
      {
        // Trailing slash: next.config's trailingSlash would 308 the bare path.
        url: `${localePath(locale, image.path)}opengraph-image/`,
        alt: image.alt,
        type: OG_CONTENT_TYPE,
        ...OG_SIZE,
      },
    ],
  };
}

/** JSON for a <script type="application/ld+json">, with < escaped so no string in it can close the tag. */
export function jsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** The BreadcrumbList block: the trail search results can show in place of the URL, from the locale home to the page itself. */
export function breadcrumbJsonLd(locale: Locale, trail: readonly { name: string; path: SeoPath }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map(({ name, path }, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name,
      item: absoluteUrl(localePath(locale, path)),
    })),
  };
}

/**
 * The WebSite block: sets the site name Google shows above each result. The
 * same on "/" and every locale home, so it names the site in English and
 * lists the zh name (zh pages' og:site_name) as an alternate.
 */
export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: ENGLISH_APP_NAME,
    // "Meanwhile" was the site's name until October 2026, so a search for it still finds the site.
    alternateName: [zhCommon.appName, "Meanwhile"],
    url: `${SITE_URL}/`,
    inLanguage: LOCALES.map((l) => HTML_LANG[l]),
  };
}

const REPO_URL = "https://github.com/JamesDimonaco/meanwhile";

/** An astronomical year as an ISO 8601 year, which numbers years the same way: -4099 (4100 BCE) is "-4099". */
function isoYear(year: number): string {
  return `${year < 0 ? "-" : ""}${String(Math.abs(year)).padStart(4, "0")}`;
}

/**
 * The Dataset block for Google Dataset Search, on /en/credits/ only: one
 * entry rather than three locale copies. Its text is the credits namespace's
 * dataset messages, which the caller fills. It names no war, so no gated
 * war's id or name can reach es/zh output. No creator: the site shows no byline.
 */
export function datasetJsonLd(
  text: { name: string; keywords: string; description: (values: { cultures: number; wars: number; from: string }) => string },
  cultures: readonly Culture[],
  wars: readonly War[],
) {
  const from = Math.min(...cultures.flatMap((c) => c.periods.map((p) => p.earliestStart)), ...wars.map((w) => warOuter(w)[0]));
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: text.name,
    description: text.description({ cultures: cultures.length, wars: wars.length, from: formatYear(from, "en") }),
    url: absoluteUrl(localePath("en", "credits")),
    sameAs: `${REPO_URL}/tree/main/data`,
    license: "https://creativecommons.org/licenses/by/4.0/",
    isAccessibleForFree: true,
    inLanguage: LOCALES.map((l) => HTML_LANG[l]),
    keywords: text.keywords,
    // Open end: some wars are still going on.
    temporalCoverage: `${isoYear(from)}/..`,
    distribution: [{ "@type": "DataDownload", encodingFormat: "application/zip", contentUrl: `${REPO_URL}/archive/refs/heads/main.zip` }],
  };
}
