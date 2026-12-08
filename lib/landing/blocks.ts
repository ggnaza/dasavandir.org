import { z } from "zod";

/**
 * Landing-page block schema (ADR-0006).
 *
 * The public marketing site is a set of `pages`, each an ordered list of blocks.
 * A block is `{ id, type, visible, data }`; `data` shape depends on `type`.
 * All user-facing copy is bilingual (`{ en, hy }`) — this is a hard requirement.
 *
 * These TypeScript defaults (DEFAULT_HOME_BLOCKS / DEFAULT_MENU) are the single
 * source of truth for the *initial* content. The DB `pages`/`menu_items` rows are
 * created lazily on first save, and the public renderer falls back to these
 * defaults when a row is absent — so a page can never render blank and the
 * migration carries no giant JSON literal.
 */

// ── Primitives ──────────────────────────────────────────────────────────────

/** A bilingual string. Both languages are always present (may be empty). */
export const localized = z.object({ en: z.string(), hy: z.string() });
export type Localized = z.infer<typeof localized>;

/** A hex colour (`#RGB` or `#RRGGBB`) — guards values interpolated into `style`. */
export const hexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Must be a hex colour like #EC5328");

/** A link target: an internal path or an absolute http(s) URL. Guards `href`. */
export const linkHref = z
  .string()
  .regex(/^(\/[^\s]*|https?:\/\/[^\s]+|mailto:[^\s]+)$/, "Must be a path or http(s) URL")
  .or(z.literal(""));

/** A button action: open the signup/login modal, or navigate to a link. */
export const buttonAction = z.enum(["signup", "login", "link"]);
export type ButtonAction = z.infer<typeof buttonAction>;

export const button = z.object({
  label: localized,
  action: buttonAction,
  href: linkHref.default(""),
});
export type Button = z.infer<typeof button>;

// ── Block data schemas ──────────────────────────────────────────────────────

/**
 * How photos in a section are shown: AEI style (black & white + brand-colour tint),
 * plain black & white, or full colour. `photoFocus` picks which part of a photo stays
 * visible when it is cropped into a shape.
 */
// Optional so pages saved before these options existed stay valid; the renderer applies the defaults.
/** An image: a full URL, or a file shipped with the site (e.g. "/educators/name.jpg"). */
export const imageSrc = z.string().url().or(z.string().regex(/^\/[A-Za-z0-9._\-/]+$/)).or(z.literal(""));

export const photoStyle = z.enum(["tint", "bw", "color"]).optional();
export const photoFocus = z.enum(["center", "top", "bottom", "left", "right"]).optional();
export type PhotoStyle = NonNullable<z.infer<typeof photoStyle>>;
export type PhotoFocus = NonNullable<z.infer<typeof photoFocus>>;

export const heroData = z.object({
  tag: localized,
  title: localized,
  titleAccent: localized,
  desc: localized,
  primary: button,
  secondary: button,
  bgColor: hexColor.default("#272626"),
  accentColor: hexColor.default("#7000E3"),
  /** Small floating badge next to the hero images (optional). */
  badge: localized.default({ en: "", hy: "" }),
  /** Up to 3 photos, shown B&W in the AEI circle / rounded-square / hexagon crops. */
  images: z.array(z.string().url().or(z.literal(""))).max(3).default([]),
  photoStyle,
  photoFocus,
});

export const statsData = z.object({
  /** Optional heading + intro + link shown above the numbers (e.g. "AEI at a glance"). */
  title: localized.default({ en: "", hy: "" }),
  desc: localized.default({ en: "", hy: "" }),
  button: button.default({ label: { en: "", hy: "" }, action: "link", href: "" }),
  bgColor: hexColor.default("#7000E3"),
  items: z
    .array(z.object({ number: localized, label: localized }))
    .max(8),
});

export const featuresData = z.object({
  title: localized,
  subtitle: localized,
  bgColor: hexColor.default("#F2F2F2"),
  cards: z
    .array(
      z.object({
        icon: z.string().max(8),
        title: localized,
        desc: localized,
        color: hexColor.default("#7000E3"),
      }),
    )
    .max(12),
});

export const ctaData = z.object({
  title: localized,
  desc: localized,
  button: button,
  bgColor: hexColor.default("#7000E3"),
});

/** Rich text authored per-language in TipTap; stored as sanitised HTML strings. */
export const richtextData = z.object({
  html: localized,
  bgColor: hexColor.default("#FFFFFF"),
});

export const imageData = z.object({
  src: z.string().url().or(z.literal("")),
  alt: localized,
  caption: localized,
  width: z.enum(["full", "contained"]).default("contained"),
});

/** A scrolling ticker band of short phrases. */
export const marqueeData = z.object({
  items: z.array(localized).max(12),
  bgColor: hexColor.default("#EF5F10"),
  textColor: hexColor.default("#272626"),
});

/**
 * Featured-courses showcase. `courseIds` is the admin's hand-picked, ordered list;
 * when empty, the newest published public/paid courses are shown (up to `limit`).
 * Clicking a card opens the course preview page (/courses/{id}) → sign-up → checkout.
 */
export const coursesData = z.object({
  title: localized,
  subtitle: localized,
  courseIds: z.array(z.string().uuid()).max(12).default([]),
  photoStyle,
  photoFocus,
  limit: z.number().int().min(1).max(12).default(6),
  cardCta: localized.default({ en: "View course", hy: "Դիտել դասընթացը" }),
  viewAll: button,
  bgColor: hexColor.default("#F2F2F2"),
});

/** Numbered "how it works" steps. */
export const stepsData = z.object({
  title: localized,
  subtitle: localized,
  bgColor: hexColor.default("#272626"),
  items: z.array(z.object({ title: localized, desc: localized })).max(6),
});

/** "About" section: a positioning statement, pillars and one photo. */
export const aboutData = z.object({
  eyebrow: localized,
  title: localized,
  titleAccent: localized,
  desc: localized,
  image: z.string().url().or(z.literal("")).default(""),
  photoStyle,
  photoFocus,
  pillars: z.array(z.object({ title: localized, desc: localized })).max(6),
  bgColor: hexColor.default("#FFFFFF"),
});

/** People grid ("Our educators"): photo, name, role, optional short bio. */
export const peopleData = z.object({
  title: localized,
  subtitle: localized,
  bgColor: hexColor.default("#F2F2F2"),
  photoStyle,
  photoFocus,
  people: z
    .array(z.object({ name: localized, role: localized, bio: localized.default({ en: "", hy: "" }), photo: imageSrc.default("") }))
    .max(24),
});

// ── Block union ─────────────────────────────────────────────────────────────

/**
 * `anchor` names the section so a menu link can scroll to it: anchor "about" ↔ link "/#about".
 * Lowercase letters, digits and dashes only (it becomes an HTML id).
 */
const blockBase = {
  id: z.string().min(1),
  visible: z.boolean().default(true),
  anchor: z.string().regex(/^[a-z0-9-]*$/, "Use lowercase letters, digits and dashes").max(40).optional(),
};

export const block = z.discriminatedUnion("type", [
  z.object({ ...blockBase, type: z.literal("hero"), data: heroData }),
  z.object({ ...blockBase, type: z.literal("stats"), data: statsData }),
  z.object({ ...blockBase, type: z.literal("features"), data: featuresData }),
  z.object({ ...blockBase, type: z.literal("cta"), data: ctaData }),
  z.object({ ...blockBase, type: z.literal("richtext"), data: richtextData }),
  z.object({ ...blockBase, type: z.literal("image"), data: imageData }),
  z.object({ ...blockBase, type: z.literal("marquee"), data: marqueeData }),
  z.object({ ...blockBase, type: z.literal("courses"), data: coursesData }),
  z.object({ ...blockBase, type: z.literal("steps"), data: stepsData }),
  z.object({ ...blockBase, type: z.literal("about"), data: aboutData }),
  z.object({ ...blockBase, type: z.literal("people"), data: peopleData }),
]);
export type Block = z.infer<typeof block>;
export type BlockType = Block["type"];

export const blockList = z.array(block);

// ── Catalog (drives the editor's "add block" menu) ──────────────────────────

export const BLOCK_CATALOG: { type: BlockType; label: string; icon: string; hint: string }[] = [
  { type: "hero", label: "Hero", icon: "🎯", hint: "Big headline, subtext, and call-to-action buttons." },
  { type: "about", label: "About", icon: "💡", hint: "Positioning statement, pillars and a photo." },
  { type: "people", label: "People / educators", icon: "👩‍🏫", hint: "Photos, names and roles (e.g. Our educators)." },
  { type: "courses", label: "Featured courses", icon: "🛒", hint: "Course cards visitors click to preview, sign up and buy. You pick which courses." },
  { type: "steps", label: "How it works", icon: "🔢", hint: "Numbered steps (e.g. choose → sign up → learn)." },
  { type: "marquee", label: "Scrolling ticker", icon: "〰️", hint: "A moving band of short phrases." },
  { type: "stats", label: "Stats bar", icon: "📊", hint: "A row of numbers with labels." },
  { type: "features", label: "Features grid", icon: "✦", hint: "A grid of feature cards with icons." },
  { type: "richtext", label: "Rich text", icon: "📝", hint: "Free-form formatted text (headings, lists, links)." },
  { type: "image", label: "Image", icon: "🖼️", hint: "A single image with optional caption." },
  { type: "cta", label: "Call to action", icon: "📣", hint: "A centred banner with one button." },
];

// ── Factory: a fresh block of a given type with sensible empty defaults ──────

const empty: Localized = { en: "", hy: "" };

/** Build a new, empty block. `id` should be a fresh unique id (e.g. crypto.randomUUID()). */
export function newBlock(type: BlockType, id: string): Block {
  switch (type) {
    case "hero":
      return {
        id, type, visible: true,
        data: {
          tag: { ...empty }, title: { ...empty }, titleAccent: { ...empty }, desc: { ...empty },
          primary: { label: { en: "Get started", hy: "Սկսել" }, action: "signup", href: "" },
          secondary: { label: { en: "Sign in", hy: "Մուտք" }, action: "login", href: "" },
          bgColor: "#272626", accentColor: "#7000E3", badge: { ...empty }, images: [],
        },
      };
    case "stats":
      return { id, type, visible: true, data: { title: { ...empty }, desc: { ...empty }, button: { label: { ...empty }, action: "link", href: "" }, bgColor: "#7000E3", items: [{ number: { ...empty }, label: { ...empty } }] } };
    case "features":
      return {
        id, type, visible: true,
        data: { title: { ...empty }, subtitle: { ...empty }, bgColor: "#F2F2F2", cards: [{ icon: "✦", title: { ...empty }, desc: { ...empty }, color: "#7000E3" }] },
      };
    case "cta":
      return { id, type, visible: true, data: { title: { ...empty }, desc: { ...empty }, button: { label: { en: "Get started", hy: "Սկսել" }, action: "signup", href: "" }, bgColor: "#7000E3" } };
    case "richtext":
      return { id, type, visible: true, data: { html: { ...empty }, bgColor: "#FFFFFF" } };
    case "image":
      return { id, type, visible: true, data: { src: "", alt: { ...empty }, caption: { ...empty }, width: "contained" } };
    case "marquee":
      return { id, type, visible: true, data: { items: [{ ...empty }], bgColor: "#EF5F10", textColor: "#272626" } };
    case "courses":
      return {
        id, type, visible: true,
        data: {
          title: { en: "Featured courses", hy: "Առաջարկվող դասընթացներ" }, subtitle: { ...empty },
          courseIds: [], limit: 6, cardCta: { en: "View course", hy: "Դիտել դասընթացը" },
          viewAll: { label: { en: "All courses →", hy: "Բոլոր դասընթացները →" }, action: "link", href: "/courses" },
          bgColor: "#F2F2F2",
        },
      };
    case "about":
      return { id, type, visible: true, data: { eyebrow: { ...empty }, title: { ...empty }, titleAccent: { ...empty }, desc: { ...empty }, image: "", pillars: [{ title: { ...empty }, desc: { ...empty } }], bgColor: "#FFFFFF" } };
    case "people":
      return { id, type, visible: true, data: { title: { ...empty }, subtitle: { ...empty }, bgColor: "#F2F2F2", people: [{ name: { ...empty }, role: { ...empty }, bio: { ...empty }, photo: "" }] } };
    case "steps":
      return { id, type, visible: true, data: { title: { ...empty }, subtitle: { ...empty }, bgColor: "#272626", items: [{ title: { ...empty }, desc: { ...empty } }] } };
  }
}
