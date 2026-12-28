import type { Locale } from "@/i18n/locales";
import { formatIsoDate, formatYear, formatYearRange } from "@/lib/years";
import { alsoAlive } from "./country";
import { localize } from "./localize";
import { defaultPeriod, meanwhile } from "./queries";
import type { Culture } from "./schema";
import type { War } from "./war-schema";
import { warSpan } from "./wars";

// Shared by generateMetadata (description tag) and the OG image routes, so
// both read the same real content instead of each inventing their own copy.

const META_DESCRIPTION_BUDGET = 155;
/** About what search results show of a title before cutting it. */
const TITLE_BUDGET = 60;

/**
 * The first sentence of a block of prose, terminal punctuation included. In
 * en/es a sentence ends only where the next one starts with a capital (or
 * ¿¡), so abbreviations like the es era label "a. e. c." don't end it.
 */
export function firstSentence(text: string, locale: Locale): string {
  const end = locale === "zh" ? text.search(/[。!?！？]/) : text.search(/[.!?](?=\s+[\p{Lu}¿¡]|$)/u);
  return end === -1 ? text : text.slice(0, end + 1);
}

/** Cuts to at most `max` characters, on a word boundary where there is one nearby, with an ellipsis. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const trimmed = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${trimmed.trimEnd()}…`;
}

function bracket(text: string, locale: Locale): string {
  return locale === "zh" ? `（${text}）` : ` (${text})`;
}

/** "<Name> (<native name>)", or just the name when there's no native name or the name already contains it (商朝, not 商朝（商）). */
export function cultureTitle(culture: Culture, locale: Locale): string {
  const name = localize(culture.name, locale);
  const native = culture.nativeName?.text;
  return native && !name.includes(native) ? `${name}${bracket(native, locale)}` : name;
}

type TitleWording = (name: string, years: string) => string;

/** The caller's wording around name and dates when it fits TITLE_BUDGET, otherwise just "<Name> (<dates>)". */
function datedTitle(name: string, years: string, locale: Locale, wording: TitleWording): string {
  const long = wording(name, years);
  return [...long].length <= TITLE_BUDGET ? long : `${name}${bracket(years, locale)}`;
}

/**
 * A culture page's <title>, worded by the culture namespace's `metaTitle`. The
 * native name stays out: it costs length and isn't what people search with.
 */
export function cultureMetaTitle(culture: Culture, locale: Locale, wording: TitleWording): string {
  const period = defaultPeriod(culture);
  return datedTitle(localize(culture.name, locale), formatYearRange(period.latestStart, period.earliestEnd, locale), locale, wording);
}

/** "<name>, <dates>. " (zh "<name>，<dates>。"), opening a meta description. */
function lead(name: string, dates: string, locale: Locale): string {
  // es era labels ("a. e. c.") already end in a period; en/zh ones don't.
  // Avoid stacking a second one.
  return locale === "zh" ? `${name}，${dates}。` : `${name}, ${dates}${dates.endsWith(".") ? "" : "."} `;
}

/**
 * "<Name> (<native>), <date range>. <first sentence of the description>",
 * truncated to the meta-description budget. Real content, not invented copy.
 */
export function cultureDescription(culture: Culture, locale: Locale): string {
  const period = defaultPeriod(culture);
  const range = formatYearRange(period.latestStart, period.earliestEnd, locale);
  const sentence = firstSentence(localize(culture.description, locale), locale);
  return truncate(`${lead(cultureTitle(culture, locale), range, locale)}${sentence}`, META_DESCRIPTION_BUDGET);
}

/** `wording` around as many of the names, from the first, as fit the meta-description budget; null when not even one does. */
function fitNames(names: readonly string[], wording: (shown: readonly string[]) => string): string | null {
  for (let n = names.length; n > 0; n--) {
    const text = wording(names.slice(0, n));
    if (text.length <= META_DESCRIPTION_BUDGET) return text;
  }
  return null;
}

/**
 * A culture's description with up to three others alive at the same time
 * (`wording` is the culture namespace's `metaSameTime`), where there is room.
 * Only certain overlaps: the page marks the others, a description can't.
 */
export function withContemporaries(
  text: string,
  culture: Culture,
  cultures: readonly Culture[],
  locale: Locale,
  wording: (names: string) => string,
): string {
  const alive = new Set(alsoAlive(culture, cultures).map((c) => c.id));
  const names = meanwhile(culture, cultures)
    .filter((card) => alive.has(card.culture.id))
    .slice(0, 3)
    .map((card) => localize(card.culture.name, locale));
  const list = new Intl.ListFormat(locale);
  return fitNames(names, (shown) => `${text}${locale === "zh" ? "" : " "}${wording(list.format(shown))}`) ?? text;
}

/** The most names a country's description lists: more reads as a pile of keywords. */
const MAX_LISTED = 5;

/** A country page's description when it lists several items: `wording` around the first of their names, with "…" when some are left out. */
export function countryDescription(names: readonly string[], locale: Locale, wording: (names: string) => string): string {
  const [comma, stop] = locale === "zh" ? ["、", "。"] : [", ", "."];
  const text = fitNames(names.slice(0, MAX_LISTED), (shown) => wording(`${shown.join(comma)}${shown.length < names.length ? "…" : stop}`));
  return text ?? truncate(wording(names.join(comma)), META_DESCRIPTION_BUDGET);
}

/** A country page's description when it lists one item: how the item relates to the country, then the item's own description. */
export function countryItemDescription(relation: string, item: string, locale: Locale): string {
  return truncate(`${relation}${locale === "zh" ? "" : " "}${item}`, META_DESCRIPTION_BUDGET);
}

/**
 * A war's dates in plain text, as WarDates shows them: its likely span, or
 * for an ongoing war the wars namespace's `ongoing` message, which the caller
 * fills (`start` is the formatted start year, `date` the asOf date).
 */
export function warYears(war: War, locale: Locale, ongoing: (start: string, date: string) => string): string {
  const { start, end, asOf } = warSpan(war);
  if (end !== null || asOf === null) return formatYearRange(start, end ?? start, locale);
  return ongoing(formatYear(start, locale), formatIsoDate(asOf, locale));
}

/** An ended war's <title>, worded by the wars namespace's `warMetaTitle`; an ongoing war's as-of date reads as noise in a title, so its name alone. */
export function warTitle(war: War, locale: Locale, years: string, wording: TitleWording): string {
  const name = localize(war.name, locale);
  return warSpan(war).end === null ? name : datedTitle(name, years, locale, wording);
}

/**
 * "<Name>, <years>. <outcome>", truncated to the meta-description budget. An
 * ongoing war's dates are the wars namespace's `ongoingSince` message, which
 * the caller fills: not WarDates' "– ongoing", since an outcome can open
 * with "Ongoing:", and `named` drops the start year when the name carries it
 * ("Russo-Ukrainian war (2022–present)").
 */
export function warDescription(
  war: War,
  locale: Locale,
  since: (start: string, date: string, named: boolean) => string,
): string {
  const name = localize(war.name, locale);
  const { start, end, asOf } = warSpan(war);
  const dates =
    end !== null || asOf === null
      ? formatYearRange(start, end ?? start, locale)
      : since(formatYear(start, locale), formatIsoDate(asOf, locale), name.includes(String(start)));
  return truncate(`${lead(name, dates, locale)}${localize(war.outcome, locale)}`, META_DESCRIPTION_BUDGET);
}

/** Up to `count` other cultures alive during this one's default period, for "Meanwhile… X, Y and Z" copy. */
export function contemporaryNames(
  culture: Culture,
  cultures: readonly Culture[],
  locale: Locale,
  count = 3,
): string[] {
  return meanwhile(culture, cultures)
    .slice(0, count)
    .map((card) => localize(card.culture.name, locale));
}
