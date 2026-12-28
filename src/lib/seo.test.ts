import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { loadMessages } from "@/i18n/messages";
import { loadCultures, loadWars } from "@/lib/data/load";
import { warOuter } from "@/lib/data/wars";
import { formatYear } from "@/lib/years";
import { breadcrumbJsonLd, datasetJsonLd, jsonLd, openGraph, pageAlternates, SITE_URL, websiteJsonLd } from "./seo";

describe("openGraph", () => {
  const image = { path: "" as const, alt: "Who Was When" };

  it("lists every other locale as an alternate by default", () => {
    expect(openGraph("en", "Who Was When", image).alternateLocale).toEqual(["es", "zh-Hans"]);
  });

  it("lists only the locales the page exists in, for a page the review gate hides", () => {
    expect(openGraph("en", "Who Was When", image, ["en"]).alternateLocale).toEqual([]);
    expect(openGraph("es", "Who Was When", image, ["en", "es"]).alternateLocale).toEqual(["en"]);
  });
});

describe("pageAlternates", () => {
  it("sends x-default to the root language chooser for the home page only", () => {
    expect(pageAlternates("es", "").languages["x-default"]).toBe("/");
    expect(pageAlternates("es", "credits").languages["x-default"]).toBe("/en/credits/");
  });
});

describe("websiteJsonLd", () => {
  // The domain root's WebSite block is the one Google reads for the site name above each result.
  it("names the site after the English app name and points at the site root", () => {
    const site = websiteJsonLd();
    expect(site.name).toBe("Who Was When");
    expect(site.url).toBe(`${SITE_URL}/`);
    expect(site["@id"]).toBe(`${SITE_URL}/#website`);
  });

  // zh pages call the site 同时代 (og:site_name); the site was called Meanwhile until October 2026.
  it("lists the Chinese name and the old name as alternates, so either finds the site", () => {
    expect(websiteJsonLd().alternateName).toEqual(["同时代", "Meanwhile"]);
  });
});

describe("breadcrumbJsonLd", () => {
  it("numbers the trail from the locale home and gives each page its full URL", () => {
    const trail = breadcrumbJsonLd("es", [
      { name: "Who Was When", path: "" },
      { name: "Guerras", path: "wars" },
      { name: "Guerras púnicas", path: "war/punic-wars" },
    ]);
    expect(trail.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Who Was When", item: `${SITE_URL}/es/` },
      { "@type": "ListItem", position: 2, name: "Guerras", item: `${SITE_URL}/es/wars/` },
      { "@type": "ListItem", position: 3, name: "Guerras púnicas", item: `${SITE_URL}/es/war/punic-wars/` },
    ]);
  });
});

describe("jsonLd", () => {
  it("escapes < so no string in the data can close the script tag", () => {
    const out = jsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({ name: "</script><script>alert(1)</script>" });
  });
});

const t = createTranslator({ locale: "en", messages: await loadMessages("en"), namespace: "credits" });

describe("datasetJsonLd", () => {
  const cultures = loadCultures();
  const wars = loadWars("en");
  const earliest = Math.min(...cultures.flatMap((c) => c.periods.map((p) => p.earliestStart)), ...wars.map((w) => warOuter(w)[0]));
  const dataset = datasetJsonLd(
    {
      name: t("datasetName", { appName: "Who Was When" }),
      keywords: t("datasetKeywords"),
      description: (values) => t("datasetDescription", values),
    },
    cultures,
    wars,
  );

  // Google drops a Dataset whose description is outside 50 to 5000 characters.
  it("describes the data in 50 to 5000 characters, with the counts from the loaded data", () => {
    expect(dataset.description.length).toBeGreaterThanOrEqual(50);
    expect(dataset.description.length).toBeLessThanOrEqual(5000);
    expect(dataset.description).toContain(`${cultures.length} civilisations and ${wars.length} wars`);
    expect(dataset.description).toContain(`from ${formatYear(earliest, "en")} to the present`);
  });

  // es/zh text falls back to English where it is missing, and the gated wars are English only.
  it("doesn't claim every record is in all three languages", () => {
    expect(dataset.description).not.toContain("in English, Spanish and Simplified Chinese");
    expect(dataset.description).toContain("most of it also in Spanish and Simplified Chinese");
  });

  it("takes its name and keywords from the credits messages", () => {
    expect(dataset.name).toBe("Who Was When: dated civilisations and wars");
    expect(dataset.keywords).toBe("history, chronology, civilisations, dynasties, wars, timeline");
  });

  it("names the CC BY 4.0 licence and where to get the data", () => {
    expect(dataset["@type"]).toBe("Dataset");
    expect(dataset.license).toBe("https://creativecommons.org/licenses/by/4.0/");
    expect(dataset.isAccessibleForFree).toBe(true);
    expect(dataset.url).toBe(`${SITE_URL}/en/credits/`);
    expect(dataset.sameAs).toBe("https://github.com/JamesDimonaco/meanwhile/tree/main/data");
    expect(dataset.distribution).toEqual([
      {
        "@type": "DataDownload",
        encodingFormat: "application/zip",
        contentUrl: "https://github.com/JamesDimonaco/meanwhile/archive/refs/heads/main.zip",
      },
    ]);
  });

  // ISO 8601 years are astronomical like the data's, so the year is used as stored; two wars are still going on.
  it("covers the earliest year in the data to an open end, as an ISO 8601 interval", () => {
    expect(dataset.temporalCoverage).toBe(`${earliest}/..`);
  });

  // Google's guidelines want markup to match what the page shows, and the credits page names no author.
  it("names no creator", () => {
    expect(dataset).not.toHaveProperty("creator");
  });
});
