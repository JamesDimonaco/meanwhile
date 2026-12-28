import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { LOCALES } from "@/i18n/locales";
import { loadMessages } from "@/i18n/messages";
import { NEVER_SHOWN } from "@/lib/data/countries";
import { generateMetadata, generateStaticParams } from "./page";

vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getTranslations: async () => (key: string, values?: Record<string, string>) => `${key}${values ? JSON.stringify(values) : ""}`,
}));
// next-intl's navigation can't load outside Next; metadata never renders a Link.
vi.mock("@/i18n/navigation", () => ({ Link: () => null }));

const codes = (locale: string) => generateStaticParams({ params: { locale } }).map((p) => p.code);

describe("country pages", () => {
  it.each(["en", "es", "zh"])("never exist for a disputed or politically loaded code in %s", (locale) => {
    for (const code of NEVER_SHOWN) expect(codes(locale)).not.toContain(code.toLowerCase());
  });

  it("exist for a civilisation's country with no war, and for a war's country with no civilisation", () => {
    for (const locale of ["en", "es", "zh"]) {
      expect(codes(locale)).toContain("pe");
      expect(codes(locale)).toContain("vn");
    }
  });

  // Argentina's only war is the Falklands War, behind the review gate in es and zh.
  it("exist only in English for a country whose only entries are gated wars", () => {
    expect(codes("en")).toContain("ar");
    expect(codes("es")).not.toContain("ar");
    expect(codes("zh")).not.toContain("ar");
  });

  it("titles the page with the country's name and keeps hreflang to the languages it exists in", async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: "en", code: "ar" }), searchParams: Promise.resolve({}) });
    expect(meta.title).toEqual({ absolute: expect.stringMatching(/^title\{"country":"Argentina","cultures":0,"wars":[1-9]\d*\}$/) });
    expect(meta.description).toMatch(/^metaDescriptionOne\{"kind":"war","country":"Argentina"\} Falklands War, 1982\u00a0CE\. ./);
    expect(Object.keys(meta.alternates?.languages ?? {})).toEqual(["en", "x-default"]);
    expect(meta.openGraph?.images).toEqual([expect.objectContaining({ url: "/en/opengraph-image/" })]);
  });
});

describe("the intro line", () => {
  const intro = async (locale: (typeof LOCALES)[number], cultures: number, wars: number) =>
    createTranslator({ locale, messages: await loadMessages(locale) })("country.intro", { country: "X", cultures, wars });

  it("names only what the page lists", async () => {
    expect(await intro("en", 0, 2)).toBe("Wars fought on the land of today's X or by its peoples.");
    expect(await intro("en", 1, 0)).toBe("Civilisations whose heartland lies in today's X.");
    expect(await intro("en", 2, 3)).toBe("Civilisations whose heartland lies in today's X, and wars fought on its land or by its peoples.");
  });

  // Ukraine and Vietnam list wars only; Bolivia a civilisation only.
  it.each(LOCALES)("in %s, never mentions civilisations on a wars-only page, or wars on a civilisations-only page", async (locale) => {
    const messages = await loadMessages(locale);
    const t = createTranslator({ locale, messages });
    expect((await intro(locale, 0, 2)).toLowerCase()).not.toContain(t("country.cultures").toLowerCase());
    expect((await intro(locale, 1, 0)).toLowerCase()).not.toContain(t("country.wars").toLowerCase());
  });
});

describe("the title and meta description", () => {
  const translator = async (locale: (typeof LOCALES)[number]) => createTranslator({ locale, messages: await loadMessages(locale) });
  const title = async (locale: (typeof LOCALES)[number], cultures: number, wars: number) =>
    (await translator(locale))("country.title", { country: "X", cultures, wars });
  const one = async (locale: (typeof LOCALES)[number], kind: "culture" | "war") =>
    (await translator(locale))("country.metaDescriptionOne", { country: "X", kind });

  it("names only what the page lists", async () => {
    expect(await title("en", 0, 2)).toBe("X history timeline: wars");
    expect(await title("en", 1, 0)).toBe("X history timeline: civilisations");
    expect(await title("en", 2, 3)).toBe("X history timeline: civilisations and wars");
    expect(await title("es", 0, 2)).toBe("X: cronología histórica de guerras");
    expect(await title("es", 2, 3)).toBe("X: cronología histórica de civilizaciones y guerras");
    expect(await title("zh", 0, 2)).toBe("X的战争时间线");
  });

  // "Wars in United States", "Cronología de Reino Unido": some names need an article after a preposition, others don't.
  it.each([
    ["en", "United States"],
    ["en", "Netherlands"],
    ["en", "Philippines"],
    ["es", "Reino Unido"],
    ["es", "Estados Unidos"],
  ] as const)("in %s, opens the title with the name, so %s needs no article", async (locale, country) => {
    const t = await translator(locale);
    for (const [cultures, wars] of [[0, 2], [1, 0], [2, 3]]) {
      expect(t("country.title", { country, cultures, wars })).toMatch(new RegExp(`^${country}(:| history timeline:) `));
    }
  });

  // "越南" + "战争" reads as 越南战争, the Vietnam War's zh title, which the review gate keeps out of zh.
  it("never runs a zh country name into 战争, which would spell a war's title", async () => {
    const title = (await translator("zh"))("country.title", { country: "越南", cultures: 0, wars: 2 });
    expect(title).not.toContain("越南战争");
  });

  // Canada's only war is the Korean War: "Korean War in today's Canada" was false.
  it("says a war was fought on the country's land or by its peoples, never just in it", async () => {
    expect(await one("en", "war")).toBe("A war fought on the land of today's X or by its peoples:");
    expect(await one("en", "culture")).toBe("A civilisation with its heartland in today's X:");
  });

  // Norway's two civilisations never overlapped, so a list can't promise overlaps.
  it("describes a list by its counts and names", async () => {
    const t = await translator("en");
    const values = { country: "X", summary: t("country.summary", { cultures: 2, wars: 1 }), names: "A, B, C." };
    expect(t("country.metaDescription", values)).toBe(
      "X history on one timeline: 2 civilisations, 1 war, each with its dates. Oldest first: A, B, C.",
    );
  });

  // Ukraine, Vietnam and Argentina list wars only; Bolivia a civilisation only.
  // Stems, so a singular ("The war", "La civilización") counts too.
  const words = { en: ["civilisation", "war"], es: ["civiliza", "guerra"], zh: ["文明", "战争"] };

  it.each(LOCALES)("in %s, never mentions civilisations on a wars-only page, or wars on a civilisations-only page", async (locale) => {
    const [cultures, wars] = words[locale];
    for (const n of [1, 2]) {
      expect((await title(locale, 0, n)).toLowerCase()).not.toContain(cultures);
      expect((await title(locale, n, 0)).toLowerCase()).not.toContain(wars);
    }
    expect((await one(locale, "war")).toLowerCase()).not.toContain(cultures);
    expect((await one(locale, "culture")).toLowerCase()).not.toContain(wars);
  });
});
