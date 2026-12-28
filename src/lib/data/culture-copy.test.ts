import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import type { Locale } from "@/i18n/locales";
import { loadMessages } from "@/i18n/messages";
import {
  contemporaryNames,
  countryDescription,
  cultureDescription,
  cultureMetaTitle,
  cultureTitle,
  firstSentence,
  truncate,
  warDescription,
  warTitle,
  warYears,
  withContemporaries,
} from "./culture-copy";
import type { Culture, Region } from "./schema";
import type { War } from "./war-schema";

const src = { citation: "Test source" };

function culture(id: string, region: Region, overrides: Partial<Culture> = {}): Culture {
  return {
    id,
    region,
    wikidataId: "Q1",
    name: { en: `${id} en`, zh: `${id}zh` },
    aliases: [],
    description: { en: `${id} first sentence. Second sentence is irrelevant here.` },
    reviewed: { es: false, zh: false },
    periods: [
      { id: "main", earliestStart: -200, latestStart: -100, earliestEnd: 100, latestEnd: 200, sources: [src], default: true, disputed: false },
    ],
    phases: [],
    events: [],
    facts: [],
    ...overrides,
  };
}

describe("firstSentence", () => {
  it("stops at the first terminal punctuation for Latin scripts", () => {
    expect(firstSentence("First bit. Second bit that should be dropped.", "en")).toBe("First bit.");
  });

  it("uses the Chinese full stop, not the Latin period, for zh", () => {
    // A Latin period inside a Wikidata id or similar shouldn't end a zh sentence early.
    expect(firstSentence("第一句包含v1.2版本号。第二句应被丢弃。", "zh")).toBe("第一句包含v1.2版本号。");
  });

  it("returns the whole string when there's no terminator", () => {
    expect(firstSentence("No terminator here", "en")).toBe("No terminator here");
  });

  it("doesn't end a sentence inside an abbreviation such as the es era label", () => {
    // Five es war descriptions were cut to "En el 499 a." on the live site.
    expect(firstSentence("Roma y Cartago lucharon entre el 264 y el 146 a. e. c. La primera fue por Sicilia.", "es")).toBe(
      "Roma y Cartago lucharon entre el 264 y el 146 a. e. c.",
    );
    expect(firstSentence("En el 499 a. e. c. las ciudades jonias se rebelaron. Atenas envió barcos.", "es")).toBe(
      "En el 499 a. e. c. las ciudades jonias se rebelaron.",
    );
  });

  it("ends a sentence before an inverted question or exclamation mark (es)", () => {
    expect(firstSentence("Primera frase. ¿Segunda?", "es")).toBe("Primera frase.");
  });
});

describe("truncate", () => {
  it("returns the text unchanged when it already fits", () => {
    expect(truncate("short", 20)).toBe("short");
  });

  it("cuts at a word boundary and adds an ellipsis when over budget", () => {
    const out = truncate("one two three four five six seven eight nine ten", 20);
    expect(out.length).toBeLessThanOrEqual(20);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/\s…$/); // no dangling space before the ellipsis
  });
});

describe("cultureTitle", () => {
  it("appends the native name in parentheses when present", () => {
    const c = culture("shang", "china", { nativeName: { text: "商", lang: "zh-Hans" } });
    expect(cultureTitle(c, "en")).toBe("shang en (商)");
  });

  it("uses full-width parentheses for zh", () => {
    const c = culture("shang", "china", { nativeName: { text: "商", lang: "zh-Hans" } });
    expect(cultureTitle(c, "zh")).toBe("shangzh（商）");
  });

  it("leaves the native name out when the localized name already contains it", () => {
    const c = culture("shang", "china", { name: { en: "Shang dynasty", zh: "商朝" }, nativeName: { text: "商", lang: "zh-Hans" } });
    expect(cultureTitle(c, "zh")).toBe("商朝");
    expect(cultureTitle(c, "en")).toBe("Shang dynasty (商)");
  });

  it("falls back to the plain name when there's no native name", () => {
    expect(cultureTitle(culture("shang", "china"), "en")).toBe("shang en");
  });
});

describe("cultureMetaTitle", () => {
  const sameTime = (name: string, years: string) => `${name} (${years}): the world at the same time`;
  // The default period here is 101 BCE – 100 CE, so a 13-letter name makes the long form exactly 60 characters.
  const named = (en: string) => culture("c", "europe", { name: { en, zh: "商朝" } });

  it("keeps the caller's wording when the whole title fits in 60 characters", () => {
    const title = cultureMetaTitle(named("n".repeat(13)), "en", sameTime);
    expect(title).toHaveLength(60);
    expect(title).toBe("nnnnnnnnnnnnn (101\u00a0BCE – 100\u00a0CE): the world at the same time");
  });

  it("drops to name and dates when the wording would push it past 60", () => {
    expect(cultureMetaTitle(named("n".repeat(14)), "en", sameTime)).toBe("nnnnnnnnnnnnnn (101\u00a0BCE – 100\u00a0CE)");
  });

  it("uses full-width brackets for zh's short form, and never adds the native name", () => {
    const long = culture("c", "china", { name: { en: "x", zh: "商".repeat(60) }, nativeName: { text: "商", lang: "zh-Hans" } });
    expect(cultureMetaTitle(long, "zh", sameTime)).toBe(`${"商".repeat(60)}（公元前101年—公元100年）`);
  });
});

describe("cultureDescription", () => {
  it("leads with name, date range and the first sentence of the description, under the SEO budget", () => {
    const c = culture("shang", "china");
    const out = cultureDescription(c, "en");
    expect(out.startsWith("shang en")).toBe(true);
    expect(out).toContain("shang first sentence.");
    expect(out.length).toBeLessThanOrEqual(155);
  });

  it("doesn't stack a second period after an era label that already ends in one (es)", () => {
    // es era labels ("a. e. c.") already end with a period.
    const c = culture("shang", "china", { description: { en: "n/a", es: "Primera frase. Segunda frase." } });
    expect(cultureDescription(c, "es")).not.toContain("..");
  });

  it("never exceeds the ~155 character meta description budget even for a long single-sentence description", () => {
    // One long run-on sentence (a single terminator at the very end) so
    // firstSentence can't shorten it first: this exercises truncate's budget.
    const c = culture("qin", "china", { description: { en: `${"word ".repeat(60)}done.` } });
    expect(cultureDescription(c, "en").length).toBeLessThanOrEqual(155);
  });
});

describe("withContemporaries", () => {
  const anchor = culture("shang", "china");
  const sameTime = (names: string) => `Same time: ${names}.`;
  const add = (text: string, others: Culture[]) => withContemporaries(text, anchor, [anchor, ...others], "en", sameTime);

  it("adds up to three names", () => {
    const others = [culture("olmec", "mesoamerica"), culture("chavin", "south-america"), culture("minoan", "europe"), culture("kush", "africa")];
    expect(add("Text.", others)).toMatch(/^Text\. Same time: \w+ en, \w+ en, and \w+ en\.$/);
  });

  it("drops names, then the whole sentence, rather than pass 155 characters", () => {
    const others = [culture("aaaaa", "mesoamerica"), culture("bbbbb", "south-america")];
    // " Same time: aaaaa en." is 21 characters.
    expect(add("x".repeat(134), others)).toMatch(/^x{134} Same time: (aaaaa|bbbbb) en\.$/);
    expect(add("x".repeat(135), others)).toBe("x".repeat(135));
  });

  it("leaves out a civilisation that only its fuzzy dates put at the same time", () => {
    const later = culture("olmec", "mesoamerica", {
      periods: [{ id: "main", earliestStart: 150, latestStart: 300, earliestEnd: 400, latestEnd: 500, sources: [src], default: true, disputed: false }],
    });
    expect(contemporaryNames(anchor, [anchor, later], "en")).toEqual(["olmec en"]);
    expect(add("Text.", [later])).toBe("Text.");
  });
});

describe("countryDescription", () => {
  const list = (names: string) => `Listed: ${names}`;

  it("lists every name when they fit", () => {
    expect(countryDescription(["Rome", "Punic Wars"], "en", list)).toBe("Listed: Rome, Punic Wars.");
    expect(countryDescription(["罗马", "布匿战争"], "zh", list)).toBe("Listed: 罗马、布匿战争。");
  });

  it("stops at a whole name, within 155 characters, with an ellipsis for the rest", () => {
    const name = "x".repeat(47);
    // "Listed: " + 3 × 47 + 2 × ", " + "…" is 154 characters.
    expect(countryDescription([name, name, name, name], "en", list)).toBe(`Listed: ${name}, ${name}, ${name}…`);
    expect(countryDescription([`${name}xx`, name, name, name], "en", list)).toBe(`Listed: ${name}xx, ${name}…`);
  });

  // Short zh names would otherwise fill the tag with fifteen of them.
  it("lists five names at most", () => {
    expect(countryDescription(["一", "二", "三", "四", "五", "六"], "zh", list)).toBe("Listed: 一、二、三、四、五…");
  });
});

describe("contemporaryNames", () => {
  it("returns up to `count` other cultures' localized names, never the culture itself", () => {
    const anchor = culture("shang", "china");
    const others = [
      culture("olmec", "mesoamerica"),
      culture("chavin", "south-america"),
      culture("minoan", "europe"),
      culture("erlitou", "china"),
    ];
    const names = contemporaryNames(anchor, [anchor, ...others], "en", 3);
    expect(names).toHaveLength(3);
    expect(names).not.toContain("shang en");
  });
});

function war(overrides: Partial<War> = {}): War {
  const t = (en: string) => ({ en });
  return {
    id: "punic-wars",
    wikidataId: "Q1",
    name: { en: "Punic Wars", es: "Guerras púnicas", zh: "布匿战争" },
    noWikiTitle: [],
    aliases: [],
    altNames: [],
    description: t("d"),
    outcome: { en: "Rome destroyed Carthage.", es: "Roma destruyó Cartago.", zh: "罗马摧毁了迦太基。" },
    tier: "standard",
    sensitive: false,
    reviewed: { es: false, zh: false },
    period: { id: "p", earliestStart: -263, latestStart: -263, earliestEnd: -145, latestEnd: -145, sources: [src], default: false, disputed: false },
    sides: [],
    phases: [],
    events: [],
    leaders: [],
    casualties: [],
    cultures: [],
    sources: [],
    ...overrides,
  };
}

const ongoing = (start: string, date: string) => `${start} – ongoing, as of ${date}`;
const noSince = () => {
  throw new Error("an ended war has no 'since'");
};
/** The wars namespace's ongoingSince message, as the war page fills it. */
async function since(locale: Locale) {
  const t = createTranslator({ locale, messages: await loadMessages(locale), namespace: "wars" });
  return (start: string, date: string, named: boolean) => t("ongoingSince", { start, date, named: String(named) });
}

describe("warYears", () => {
  it("formats an ended war's likely span as a year range", () => {
    expect(warYears(war(), "en", ongoing)).toBe("264–146\u00a0BCE");
  });

  it("shows one year for a war that starts and ends in the same year, in the title and description too", () => {
    const w = war({ period: { id: "p", earliestStart: 1982, latestStart: 1982, earliestEnd: 1982, latestEnd: 1982, sources: [src], default: false, disputed: false } });
    expect(warTitle(w, "en", warYears(w, "en", ongoing), (name, years) => `${name} (${years})`)).toBe("Punic Wars (1982\u00a0CE)");
    expect(warDescription(w, "es", noSince)).toBe("Guerras púnicas, 1982\u00a0e.\u00a0c. Roma destruyó Cartago.");
    expect(warTitle(w, "zh", warYears(w, "zh", ongoing), (name, years) => `${name}（${years}）`)).toBe("布匿战争（公元1982年）");
  });

  it("words an ongoing war through the caller's ongoing message, with its start year and asOf date", () => {
    const w = war({
      period: undefined,
      ongoing: { earliestStart: 2022, latestStart: 2022, asOf: "2026-09-30", sources: [src], disputed: false },
    });
    expect(warYears(w, "en", ongoing)).toBe("2022\u00a0CE – ongoing, as of 30 September 2026");
  });
});

describe("warTitle", () => {
  const plain = (name: string, years: string) => `${name} (${years})`;
  it("uses the caller's wording when it fits in 60 characters, else name and years, in full-width brackets for zh", () => {
    const outcome = (name: string, years: string) => `${name} (${years}): timeline and outcome`;
    expect(warTitle(war(), "en", "264–146 BCE", outcome)).toBe("Punic Wars (264–146 BCE): timeline and outcome");
    const long = (name: string) => name.repeat(9);
    expect(warTitle(war(), "en", "264–146 BCE", long)).toBe("Punic Wars (264–146 BCE)");
    expect(warTitle(war({ name: { en: "x", es: "x", zh: "布匿战争布匿战争" } }), "zh", "公元前264—前146年", long)).toBe("布匿战争布匿战争（公元前264—前146年）");
  });

  // "Russo-Ukrainian war (2022–present) (2022 CE – ongoing, as of …)": the as-of date belongs in the description.
  it("leaves an ongoing war's title as its name", () => {
    const w = war({
      period: undefined,
      ongoing: { earliestStart: 2022, latestStart: 2022, asOf: "2026-09-30", sources: [src], disputed: false },
    });
    expect(warTitle(w, "en", "2022 CE – ongoing, as of 30 September 2026", plain)).toBe("Punic Wars");
  });
});

describe("warDescription", () => {
  it("is '<Name>, <years>. <outcome>' in en", () => {
    expect(warDescription(war(), "en", noSince)).toBe("Punic Wars, 264–146\u00a0BCE. Rome destroyed Carthage.");
  });

  it("doesn't stack a second period after the es era label", () => {
    expect(warDescription(war(), "es", noSince)).toBe("Guerras púnicas, 264–146\u00a0a.\u00a0e.\u00a0c. Roma destruyó Cartago.");
  });

  it("uses Chinese punctuation in zh", () => {
    expect(warDescription(war(), "zh", noSince)).toBe("布匿战争，公元前264—前146年。罗马摧毁了迦太基。");
  });

  it("cuts to exactly the 155-character meta description budget", () => {
    // No spaces, so truncate can't stop early on a word boundary: the length is the budget itself.
    expect(warDescription(war({ outcome: { en: "x".repeat(300) } }), "en", noSince)).toHaveLength(155);
  });

  // "Russo-Ukrainian war (2022–present), 2022 CE – ongoing, as of 1 October 2026. Ongoing: …" spent a third of the budget on repeats.
  describe("for an ongoing war", () => {
    const going = (name: War["name"], outcome: War["outcome"]) =>
      war({ name, outcome, period: undefined, ongoing: { earliestStart: 2022, latestStart: 2022, asOf: "2026-10-01", sources: [src], disputed: false } });
    const named = going(
      { en: "Russo-Ukrainian war (2022–present)", es: "Guerra ruso-ucraniana", zh: "俄乌战争 (2022年至今)" },
      { en: "Ongoing: no ceasefire.", es: "En curso: sin alto el fuego.", zh: "仍在进行：未能停火。" },
    );

    it("gives the start year and the as-of date, without WarDates' 'ongoing'", async () => {
      expect(warDescription(named, "es", await since("es"))).toBe(
        "Guerra ruso-ucraniana, desde 2022\u00a0e.\u00a0c., a fecha de 1 de octubre de 2026. En curso: sin alto el fuego.",
      );
    });

    it("leaves the start year out when the name already carries it", async () => {
      expect(warDescription(named, "en", await since("en"))).toBe(
        "Russo-Ukrainian war (2022–present), as of 1 October 2026. Ongoing: no ceasefire.",
      );
      expect(warDescription(named, "zh", await since("zh"))).toBe("俄乌战争 (2022年至今)，截至2026年10月1日。仍在进行：未能停火。");
    });
  });
});
