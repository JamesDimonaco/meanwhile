import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { SourceList } from "@/components/culture/culture-events";
import { regionsIn } from "@/components/filters/region-filter";
import { CountryLink } from "@/components/identity/country-link";
import { HeartlandFlags } from "@/components/identity/heartland-flags";
import { JoinedList } from "@/components/joined-list";
import { MeanwhileCards } from "@/components/meanwhile/meanwhile-cards";
import { YearText } from "@/components/settings/year-text";
import { EventStory } from "@/components/territory-map/culture-story";
import { Casualties } from "@/components/wars/casualties";
import { SideList, WarDates } from "@/components/wars/war-parts";
import { WarBar } from "@/components/wars/war-bar";
import { isLocale, LOCALES, type Locale } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page-locale";
import { warDescription, warTitle, warYears } from "@/lib/data/culture-copy";
import { hasTerritoryMap, loadCultures, loadWars } from "@/lib/data/load";
import { localize } from "@/lib/data/localize";
import { activeAt, meanwhileAtYear } from "@/lib/data/queries";
import type { War } from "@/lib/data/war-schema";
import { countriesToday, isShownIn, warSpan } from "@/lib/data/wars";
import { breadcrumbJsonLd, jsonLd, openGraph, pageAlternates } from "@/lib/seo";
import { BackLink } from "@/components/ui/back-link";
import { Page, PageTitle, Section, TALL_LINK, TEXT_LINK } from "@/components/ui/page";
import { cn } from "@/lib/utils";

export const dynamic = "force-static";
export const dynamicParams = false;

/** The review gate: a war gets a page only in the languages it is shown in. */
export function generateStaticParams({ params }: { params: { locale: string } }) {
  if (!isLocale(params.locale)) return [];
  return loadWars(params.locale).map((w) => ({ id: w.id }));
}

function findWar(id: string, locale: Locale) {
  const war = loadWars(locale).find((w) => w.id === id);
  if (!war) notFound();
  return war;
}

export async function generateMetadata({ params }: PageProps<"/[locale]/war/[id]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const { id } = await params;
  const war = findWar(id, locale);
  const shownIn = LOCALES.filter((l) => isShownIn(war, l));
  const appName = (await getTranslations({ locale, namespace: "common" }))("appName");
  const tWars = await getTranslations({ locale, namespace: "wars" });
  const name = localize(war.name, locale);
  const years = warYears(war, locale, (start, date) => tWars.markup("ongoing", { start: () => start, date }));
  return {
    // Without the layout's " · <app name>" suffix: it pushed titles past what search results show.
    title: { absolute: warTitle(war, locale, years, (name, years) => tWars("warMetaTitle", { name, years })) },
    description: warDescription(war, locale, (start, date, named) => tWars("ongoingSince", { start, date, named: String(named) })),
    alternates: pageAlternates(locale, `war/${id}`, shownIn),
    // Names the segment's opengraph-image itself, since Next's own URL for it
    // has no trailing slash; and the layout's openGraph would list every locale.
    openGraph: openGraph(locale, appName, { path: `war/${id}`, alt: name }, shownIn),
  };
}

/** One war: names, dates, sides, account, phases, map and events, leaders, deaths, links back into the rest of the site. */
export default async function WarPage({ params }: PageProps<"/[locale]/war/[id]">) {
  const locale = await pageLocale(params);
  const { id } = await params;
  const war = findWar(id, locale);
  const t = await getTranslations("wars");
  const tCommon = await getTranslations("common");
  const tMap = await getTranslations("map");
  const cultures = loadCultures();
  const shown = loadWars(locale);
  const span = warSpan(war);

  const ownCultures = new Set([
    ...war.cultures,
    ...war.sides.flatMap((s) => s.members.flatMap((m) => (m.kind === "culture" ? [m.id] : []))),
  ]);
  const cultureNames = Object.fromEntries(cultures.map((c) => [c.id, localize(c.name, locale)]));
  const eventWorld = Object.fromEntries(
    war.events.map((e) => [e.id, activeAt(cultures, e.start).filter((a) => !ownCultures.has(a.culture.id))]),
  );
  const { candidates, cards } = meanwhileAtYear(span.start, cultures, [...ownCultures]);
  const anchorRegion = cultures.find((c) => ownCultures.has(c.id))?.region ?? null;
  const before = shown.find((w) => w.id === war.follows);
  const after = shown.filter((w) => w.follows === war.id);
  const linked = cultures.filter((c) => war.cultures.includes(c.id));
  const hasBorders = hasTerritoryMap(war.id);
  const sideLabels = new Map(war.sides.map((s) => [s.id, localize(s.label, locale)]));
  const countries = countriesToday(war, locale);
  const followLink = (w: War) => ({
    name: localize(w.name, locale),
    label: (chunks: ReactNode) => <span className="text-muted-foreground">{chunks}</span>,
    link: (chunks: ReactNode) => (
      <Link prefetch={false} href={`/war/${w.id}`} className={cn(TEXT_LINK, "font-medium")}>
        {chunks}
      </Link>
    ),
  });

  return (
    <Page as="article">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(
            breadcrumbJsonLd(locale, [
              { name: tCommon("appName"), path: "" },
              { name: tCommon("nav.wars"), path: "wars" },
              { name: localize(war.name, locale), path: `war/${id}` },
            ]),
          ),
        }}
      />
      <header className="flex flex-col gap-3">
        <BackLink href="/wars">{tCommon("nav.wars")}</BackLink>
        <PageTitle>{localize(war.name, locale)}</PageTitle>
        {war.altNames.length > 0 && (
          <ul className="flex flex-col gap-0.5 text-sm text-muted-foreground">
            {war.altNames.map((a) => (
              <li key={a.text}>
                {t.rich(a.gloss ? "altNameGloss" : "altName", {
                  usedBy: localize(a.usedBy, locale),
                  gloss: a.gloss ? localize(a.gloss, locale) : "",
                  name: () => (
                    <span lang={a.lang} className="text-foreground">
                      {a.text}
                    </span>
                  ),
                })}
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted-foreground">
          <WarDates span={span} explain />
        </p>
        <WarBar war={war} />
        <Link
          prefetch={false}
          href={{ pathname: "/timeline", query: { year: String(span.start) } }}
          className={cn(TEXT_LINK, TALL_LINK, "text-sm")}
        >
          {tMap("onTimeline")}
        </Link>
        {locale !== "en" && !war.reviewed[locale] && (
          <p className="text-sm text-muted-foreground">{tCommon("machineTranslated")}</p>
        )}
      </header>

      <Section title={t("sides")}>
        <SideList sides={war.sides} cultureNames={cultureNames} linkCultures />
        {countries.length > 0 && (
          <p className="text-sm">
            {t.rich("countriesToday", {
              countries: () => <JoinedList items={countries.map((code) => <CountryLink key={code} code={code} />)} />,
            })}
          </p>
        )}
      </Section>

      <Section title={t("account")}>
        <p className="text-base leading-relaxed">{localize(war.description, locale)}</p>
        <p className="text-base leading-relaxed">
          {t.rich("outcome", {
            outcome: localize(war.outcome, locale),
            label: (chunks) => <span className="font-semibold">{chunks}</span>,
          })}
        </p>
      </Section>

      {war.events.length > 0 && (
        <Section title={t("events")}>
          <EventStory
            events={war.events}
            eventWorld={eventWorld}
            id={war.id}
            hasBorders={hasBorders}
            allPins
            nameSelf
          />
        </Section>
      )}

      {war.leaders.length > 0 && (
        <Section title={t("leaders")}>
          <ul className="flex flex-col gap-1.5 text-sm">
            {war.leaders.map((l) => (
              <li key={l.wikidataId}>
                <span className="font-medium">{localize(l.name, locale)}</span>
                <span className="text-muted-foreground">
                  {" · "}
                  {localize(l.role, locale)} · {sideLabels.get(l.side)}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {war.casualties.length > 0 && (
        <Section title={t("casualties")}>
          <Casualties casualties={war.casualties} sides={war.sides} />
        </Section>
      )}

      {(before || after.length > 0) && (
        <nav className="flex flex-col gap-2 text-base">
          {before && <p>{t.rich("before", followLink(before))}</p>}
          {after.map((w) => (
            <p key={w.id}>{t.rich("after", followLink(w))}</p>
          ))}
        </nav>
      )}

      {linked.length > 0 && (
        <Section title={t("cultures")}>
          <ul className="flex flex-col">
            {linked.map((c) => (
              <li key={c.id}>
                <Link prefetch={false} href={`/c/${c.id}`} className={cn(TEXT_LINK, TALL_LINK, "gap-1.5")}>
                  {localize(c.name, locale)}
                  <HeartlandFlags cultureId={c.id} />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {candidates.length > 0 && (
        <Section title={tMap.rich("elsewhere", { year: () => <YearText year={span.start} explain /> })}>
          <MeanwhileCards
            anchor={null}
            candidates={candidates}
            cards={cards}
            anchorRegion={anchorRegion}
            regions={regionsIn(cultures)}
            locale={locale}
          />
        </Section>
      )}

      <SourceList sources={war.sources} as="h2" />
    </Page>
  );
}
