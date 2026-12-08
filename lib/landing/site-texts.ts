/**
 * Site-wide texts of the public website that live outside the homepage sections:
 * header buttons, footer, course cards, the course catalog and the course preview page.
 *
 * Defaults live here (bilingual). The admin edits them in Admin → Website → Site texts;
 * overrides are stored as one JSON value in the `settings` table under SITE_TEXTS_KEY.
 * Any key missing from the stored value falls back to its default, so adding a new key
 * never breaks the site. Safe to import from client and server code.
 */

export interface Bi { en: string; hy: string }

export const SITE_TEXTS_KEY = "site_texts";

interface Def { label: string; hint?: string; en: string; hy: string; multiline?: boolean }

export const SITE_TEXT_GROUPS: { title: string; keys: Record<string, Def> }[] = [
  {
    title: "Header & footer",
    keys: {
      signIn: { label: "Header: sign-in button", en: "Sign in", hy: "Մուտք" },
      getStarted: { label: "Header: main button", en: "Get started", hy: "Սկսել" },
      footerTagline: {
        label: "Footer: sentence under the logo",
        multiline: true,
        en: "Armenia's all-in-one learning and assessment platform, by Armenia Education Initiative.",
        hy: "Հայաստանի համապարփակ ուսումնառության և գնահատման հարթակը՝ Հայաստանի կրթական նախաձեռնությունից։",
      },
      footerOrg: { label: "Footer: copyright name", en: "Armenia Education Initiative", hy: "Հայաստանի կրթական նախաձեռնություն" },
      footerRights: { label: "Footer: rights text", en: "All rights reserved.", hy: "Բոլոր իրավունքները պաշտպանված են։" },
    },
  },
  {
    title: "Course cards (homepage & catalog)",
    keys: {
      free: { label: "Free label", en: "Free", hy: "Անվճար" },
      paid: { label: "Paid label (when no price is set)", en: "Paid", hy: "Վճարովի" },
      langHy: { label: "Language: Armenian", en: "Armenian", hy: "Հայերեն" },
      langEn: { label: "Language: English", en: "English", hy: "Անգլերեն" },
      viewCourse: { label: "Card link", en: "View course →", hy: "Դիտել դասընթացը →" },
    },
  },
  {
    title: "Course catalog page (/courses)",
    keys: {
      catalogTitle: { label: "Title", en: "All courses", hy: "Բոլոր դասընթացները" },
      catalogSubtitle: {
        label: "Subtitle",
        multiline: true,
        en: "Learn, get assessed and get certified — courses by educators of Armenia Education Initiative.",
        hy: "Սովորեք, անցեք գնահատում և ստացեք հավաստագիր՝ Հայաստանի կրթական նախաձեռնության մանկավարժների դասընթացներով։",
      },
      catalogEmpty: { label: "Text when no course matches the filters", en: "No courses found.", hy: "Դասընթացներ չեն գտնվել։" },
    },
  },
  {
    title: "Course preview page (where visitors buy)",
    keys: {
      backToCourses: { label: "Header: back link", en: "← All courses", hy: "← Բոլոր դասընթացները" },
      modules: { label: "Word “modules” (after the number)", en: "modules", hy: "մոդուլ" },
      toComplete: { label: "Duration suffix", en: "to complete", hy: "ավարտելու համար" },
      outcomesTitle: { label: "Section title: outcomes", en: "What you'll achieve", hy: "Ինչի կհասնեք" },
      modulesTitle: { label: "Section title: modules", en: "Course modules", hy: "Դասընթացի մոդուլները" },
      oneTime: { label: "Under the price (paid)", en: "One-time payment", hy: "Միանվագ վճարում" },
      freeForever: { label: "Under the price (free)", en: "Free forever", hy: "Միշտ անվճար" },
      enrollPaid: { label: "Buy button (paid course)", en: "Enroll now →", hy: "Գրանցվել հիմա →" },
      enrollFree: { label: "Buy button (free course)", en: "Start for free →", hy: "Սկսել անվճար →" },
      continueLearning: { label: "Button when already enrolled", en: "Continue learning →", hy: "Շարունակել ուսումը →" },
      createAccountHint: { label: "Small text under the button", en: "Create your account in seconds. Already have one?", hy: "Ստեղծեք հաշիվ վայրկյանների ընթացքում։ Արդեն ունե՞ք։" },
      signInLink: { label: "Sign-in link (after the small text)", en: "Sign in", hy: "Մուտք գործել" },
      perkTutor: { label: "Extra perk line in the price box", en: "AI tutor in every lesson", hy: "AI ուսուցիչ յուրաքանչյուր դասում" },
    },
  },
];

export type SiteTextKey = string;
export type SiteTexts = Record<SiteTextKey, Bi>;

export const SITE_TEXT_KEYS: string[] = SITE_TEXT_GROUPS.flatMap((g) => Object.keys(g.keys));

export const DEFAULT_SITE_TEXTS: SiteTexts = Object.fromEntries(
  SITE_TEXT_GROUPS.flatMap((g) => Object.entries(g.keys).map(([k, d]) => [k, { en: d.en, hy: d.hy }])),
);

/** Merge stored overrides onto the defaults; ignores unknown keys and non-string values. */
export function mergeSiteTexts(stored: unknown): SiteTexts {
  const out: SiteTexts = { ...DEFAULT_SITE_TEXTS };
  if (!stored || typeof stored !== "object") return out;
  const o = stored as Record<string, unknown>;
  for (const key of SITE_TEXT_KEYS) {
    const v = o[key];
    if (v && typeof v === "object") {
      const b = v as Record<string, unknown>;
      out[key] = {
        en: typeof b.en === "string" ? b.en : out[key].en,
        hy: typeof b.hy === "string" ? b.hy : out[key].hy,
      };
    }
  }
  return out;
}

/** Pick a text for a language (falls back to English, then the key). */
export function st(texts: SiteTexts, key: string, lang: "en" | "hy"): string {
  const v = texts[key] ?? DEFAULT_SITE_TEXTS[key];
  if (!v) return key;
  return v[lang] || v.en || "";
}
