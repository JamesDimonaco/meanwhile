import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { CountryItemCard } from "@/components/country/country-item-card";
import { CountryTimeline } from "@/components/country/country-timeline";
import { CountryLink } from "@/components/identity/country-link";
import { CountryFlag } from "@/components/identity/heartland-flags";
import { JoinedList } from "@/components/joined-list";
import { toTimelineBar } from "@/components/timeline/timeline-layout";
import { isLocale, LOCALES, type Locale } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page-locale";
import { countryCodes, countryItems, itemId, openingView, overlapping, type CountryItem } from "@/lib/data/country";
import { countryDescription, countryItemDescription, cultureDescription, warDescription } from "@/lib/data/culture-copy";
import { loadCultures, loadHeartland, loadWars } from "@/lib/data/load";
import { localize } from "@/lib/data/localize";
import { countryName, isNation, UNION } from "@/lib/data/nations";
import { breadcrumbJsonLd, jsonLd, openGraph, pageAlternates } from "@/lib/seo";
import { BackLink } from "@/components/ui/back-link";
import { Page, PAGE_WIDTH, PageIntro, PageTitle, SectionHeading, TEXT_LINK } from "@/components/ui/page";
import { cn } from "@/lib/utils";

export const dynamic = "force-static";
export const dynamicParams = false;

const hasPage = (code: string, locale: Locale) => countryCodes(loadHeartland(), loadWars(locale)).includes(code.toUpperCase());
const pageItems = (code: string, locale: Locale) => countryItems(code.toUpperCase(), loadCultures(), loadHeartland(), loadWars(locale));
/** How many civilisations and wars a page lists: its title, description and intro name only those. */
function counts(items: readonly CountryItem[]) {
  const cultures = items.filter((i) => i.kind === "culture").length;
  return { cultures, wars: items.length - cultures };
}

const nameOf = (item: CountryItem, locale: Locale) => localize(item.kind === "culture" ? item.culture.name : item.war.name, locale);

/** A country has a page in a language when a civilisation's heartland or a war shown in it lists the country. */
export function generateStaticParams({ params }: { params: { locale: string } }) {
  if (!isLocale(params.locale)) return [];
  return countryCodes(loadHeartland(), loadWars(params.locale)).map((code) => ({ code: code.toLowerCase() }));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/country/[code]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const { code } = await params;
  const t = await getTranslations({ locale, namespace: "country" });
  const country = countryName(code.toUpperCase(), locale);
  const items = pageItems(code, locale);
  const listed = counts(items);
  const shownIn = LOCALES.filter((l) => hasPage(code, l));
  const appName = (await getTranslations({ locale, namespace: "common" }))("appName");
  const tWars = await getTranslations({ locale, namespace: "wars" });
  const [only, ...others] = items;
  // A one-item page has nothing to list, so it describes its item.
  const description =
    others.length > 0
      ? countryDescription(items.map((i) => nameOf(i, locale)), locale, (names) =>
          t("metaDescription", { country, summary: t("summary", listed), names }),
        )
      : countryItemDescription(
          t("metaDescriptionOne", { kind: only.kind, country }),
          only.kind === "culture"
            ? cultureDescription(only.culture, locale)
            : warDescription(only.war, locale, (start, date, named) => tWars("ongoingSince", { start, date, named: String(named) })),
          locale,
        );
  return {
    // Without the layout's " · <app name>" suffix: it pushed titles past what search results show.
    title: { absolute: t("title", { country, ...listed }) },
    description,
    alternates: pageAlternates(locale, `country/${code}`, shownIn),
    // The default share image; the layout's openGraph would list every locale.
    openGraph: openGraph(locale, appName, { path: "", alt: appName }, shownIn),
  };
}

/** One country: its civilisations and wars on one timeline, then as a list, oldest first, with what overlapped. */
export default async function CountryPage({ params }: PageProps<"/[locale]/country/[code]">) {
  const locale = await pageLocale(params);
  const { code } = await params;
  if (!hasPage(code, locale)) notFound();
  const t = await getTranslations("country");
  const tWars = await getTranslations("wars");
  const appName = (await getTranslations("common"))("appName");
  const upper = code.toUpperCase();
  const country = countryName(upper, locale);
  const items = pageItems(code, locale);
  const overlaps = overlapping(items);
  const cultureNames = Object.fromEntries(loadCultures().map((c) => [c.id, localize(c.name, locale)]));
  const listed = counts(items);
  const nations = upper === UNION ? countryCodes(loadHeartland(), loadWars(locale)).filter(isNation) : [];

  return (
    <Page as="section" width="wide">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(
            breadcrumbJsonLd(locale, [
              { name: appName, path: "" },
              { name: tWars("title"), path: "wars" },
              { name: country, path: `country/${code}` },
            ]),
          ),
        }}
      />
      <header className={cn("flex flex-col gap-2", PAGE_WIDTH.reading)}>
        <BackLink href="/wars">{tWars("allCountries")}</BackLink>
        <PageTitle className="flex items-center gap-2">
          <CountryFlag code={upper} />
          {country}
        </PageTitle>
        {isNation(upper) && (
          <p className="text-sm">
            {t.rich("partOf", {
              link: (chunks) => (
                <Link prefetch={false} href={`/country/${UNION.toLowerCase()}`} className={cn(TEXT_LINK, "inline-flex items-center gap-1")}>
                  <CountryFlag code={UNION} />
                  {chunks}
                </Link>
              ),
            })}
          </p>
        )}
        {nations.length > 0 && (
          <p className="text-sm">
            {t.rich("nations", { items: () => <JoinedList items={nations.map((n) => <CountryLink key={n} code={n} />)} /> })}
          </p>
        )}
        <p className="font-medium">{t("summary", listed)}</p>
        <PageIntro>{t("intro", { country, ...listed })}</PageIntro>
      </header>

      <section className="flex flex-col gap-3">
        <SectionHeading>{t("timeline")}</SectionHeading>
        <CountryTimeline bars={items.map((item) => toTimelineBar(item, locale))} opening={openingView(items)} />
      </section>

      <section className="flex flex-col gap-3">
        <SectionHeading>{t("list")}</SectionHeading>
        <ol className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
          {items.map((item) => (
            <li key={itemId(item)}>
              <CountryItemCard item={item} overlaps={overlaps.get(itemId(item)) ?? []} cultureNames={cultureNames} country={upper} />
            </li>
          ))}
        </ol>
      </section>
    </Page>
  );
}
