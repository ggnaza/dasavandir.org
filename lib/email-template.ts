// Editable invitation emails (ADR-0015): the block design, its validation and the
// email-safe renderer. Pure — only npm imports — so `node --test` can load it
// (see lib/email-template.test.ts). The server renders both the preview and the
// sent email with this file, so what the editor shows is what is sent.
import sanitizeHtml from "sanitize-html";
import { z } from "zod";

export const TEMPLATE_KINDS = ["course_invite", "course_enrolled", "attestation_invite"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];
export const COURSE_KINDS: readonly TemplateKind[] = ["course_invite", "course_enrolled"];

/** Who a block is for. Only the attestation invitation has two kinds of recipient. */
export type Audience = "new" | "existing";

export const KIND_INFO: Record<TemplateKind, { label: string; variables: { token: string; label: string; sample: string }[]; audiences: boolean; list: boolean }> = {
  course_invite: {
    label: "Course invitation (new learner)",
    variables: [
      { token: "name", label: "First name", sample: "Anna" },
      { token: "email", label: "Email", sample: "anna@example.org" },
      { token: "course", label: "Course title", sample: "Sample course" },
      { token: "link", label: "Sign-up link", sample: "https://dasavandir.org/auth/signup" },
    ],
    audiences: false,
    list: false,
  },
  course_enrolled: {
    label: "Enrolled in a course",
    variables: [
      { token: "name", label: "First name", sample: "Anna" },
      { token: "email", label: "Email", sample: "anna@example.org" },
      { token: "course", label: "Course title", sample: "Sample course" },
      { token: "link", label: "Course link", sample: "https://dasavandir.org/learn/courses/sample" },
    ],
    audiences: false,
    list: false,
  },
  attestation_invite: {
    label: "Attestation test invitation",
    variables: [
      { token: "name", label: "Name", sample: "Անի Պետրոսյան" },
      { token: "email", label: "Email", sample: "ani@example.org" },
      { token: "subjects", label: "Tests (one line)", sample: "Մաթեմատիկա — 90 րոպե, Ֆիզիկա" },
      { token: "link", label: "Start link", sample: "https://dasavandir.org/attestation" },
    ],
    audiences: true,
    list: true,
  },
};

const LIMITS = { blocks: 60, text: 20000, short: 500, url: 2000, subject: 200, json: 200_000 } as const;

const color = z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Colours are #rgb or #rrggbb");
const align = z.enum(["left", "center", "right"]);
const show = z.enum(["all", "new", "existing"]).default("all");
const id = z.string().min(1).max(40);
const short = z.string().max(LIMITS.short);
const url = z.string().max(LIMITS.url);

const blockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("header"), id, show, text: short, logoUrl: url.default(""), logoWidth: z.number().int().min(40).max(520).default(160), color, textColor: color, align: align.default("left") }),
  z.object({ type: z.literal("heading"), id, show, text: short, size: z.enum(["lg", "md", "sm"]).default("lg"), color, align }),
  z.object({ type: z.literal("text"), id, show, html: z.string().max(LIMITS.text), color, size: z.enum(["md", "sm"]).default("md"), align }),
  z.object({ type: z.literal("image"), id, show, url, alt: short.default(""), width: z.number().int().min(10).max(100).default(100), href: url.default(""), align }),
  z.object({ type: z.literal("button"), id, show, label: short, url, color, textColor: color, align }),
  z.object({ type: z.literal("list"), id, show, color }),
  z.object({ type: z.literal("divider"), id, show, color }),
  z.object({ type: z.literal("spacer"), id, show, height: z.number().int().min(4).max(120) }),
]);

export const designSchema = z.object({
  version: z.literal(1),
  settings: z.object({ background: color, contentBackground: color, font: z.enum(["sans", "serif"]).default("sans") }),
  blocks: z.array(blockSchema).max(LIMITS.blocks),
});

export type Block = z.infer<typeof blockSchema>;
export type BlockType = Block["type"];
export type Design = z.infer<typeof designSchema>;

export const subjectSchema = z.string().trim().min(1, "Subject is required").max(LIMITS.subject);

/** Validate + sanitize a design from the editor. Rich text is cleaned here and again at render. */
export function parseDesign(input: unknown): { design: Design } | { error: string } {
  if (JSON.stringify(input ?? null).length > LIMITS.json) return { error: "The email is too large." };
  const r = designSchema.safeParse(input);
  if (!r.success) {
    const issue = r.error.issues[0];
    return { error: `${issue.path.join(".") || "design"}: ${issue.message}` };
  }
  const ids = new Set<string>();
  for (const b of r.data.blocks) {
    if (ids.has(b.id)) return { error: "Two blocks share an id." };
    ids.add(b.id);
    const urls = b.type === "button" ? [b.url] : b.type === "image" ? [b.url, b.href] : b.type === "header" ? [b.logoUrl] : b.type === "text" ? hrefsOf(cleanRich(b.html)) : [];
    for (const u of urls) {
      const bad = badUrlToken(u);
      if (bad) return { error: `${bad} can't be used in a link or image address — only {link} or {email}.` };
    }
  }
  return { design: { ...r.data, blocks: r.data.blocks.map((b) => (b.type === "text" ? { ...b, html: cleanRich(b.html) } : b)) } };
}

// ---------------------------------------------------------------- sanitizing

const COLOR_STYLE = [/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i, /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/i];
const RICH_TAGS = ["p", "br", "strong", "b", "em", "i", "u", "s", "a", "ul", "ol", "li", "span"];

const STRICT: sanitizeHtml.IOptions = {
  allowedTags: RICH_TAGS,
  allowedAttributes: { a: ["href"], "*": ["style"] },
  allowedStyles: { "*": { color: COLOR_STYLE, "text-align": [/^(left|center|right|justify)$/] } },
  allowedSchemes: ["https", "mailto"],
  allowedSchemesAppliedToAttributes: ["href"],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
};

/** The editor's rich text, reduced to the tags and styles an email can carry. */
export function cleanRich(html: string): string {
  return sanitizeHtml(html ?? "", STRICT);
}

const URL_OK = /^(?:https:\/\/|mailto:)/i;
/** An absolute https/mailto URL, or "" (http:, javascript:, data:, relative and `{token}` leftovers are dropped). */
export function safeUrl(u: string): string {
  const t = (u ?? "").trim();
  if (!URL_OK.test(t) || /[\s"'<>`]/.test(t)) return "";
  if (/^https:/i.test(t)) {
    try {
      if (!new URL(t).hostname) return "";
    } catch {
      return "";
    }
  }
  return t;
}

/**
 * A URL field after filling: https/mailto as usual, or — only when it is exactly the
 * recipient's own {link}, which our code built — plain http too (local/dev origins).
 */
function urlOut(raw: string, vars: Vars): string {
  const filled = fill(raw, vars).trim();
  return safeUrl(filled) || trustedLink(filled, vars);
}
function trustedLink(u: string, vars: Vars): string {
  const link = (vars.link ?? "").trim();
  return link && u === link && /^http:\/\/[^\s"'<>`]+$/i.test(link) ? link : "";
}
/** Images: https only (no mailto, no tracking over plain http). */
const safeImage = (u: string) => (/^https:\/\//i.test(u.trim()) ? safeUrl(u) : "");

const hrefsOf = (html: string) => Array.from(html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/gi), (m) => m[1]);

/** Tokens a URL field may hold: the recipient's own link, or their email (for mailto:). Names are user-typed. */
const URL_TOKENS = new Set(["link", "email"]);
function badUrlToken(u: string): string | null {
  const m = (u ?? "").match(/\{([a-z_]+)\}/g) ?? [];
  for (const t of m) if (!URL_TOKENS.has(t.slice(1, -1))) return t;
  return null;
}

export function escapeHtml(s: string): string {
  return (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// ---------------------------------------------------------------- variables

export type Vars = Record<string, string>;
const TOKEN = /\{([a-z_]+)\}/g;

/** Replace `{token}` with its value; unknown tokens stay as typed. `enc` encodes each value. */
function fill(s: string, vars: Vars, enc: (v: string) => string = (v) => v): string {
  return (s ?? "").replace(TOKEN, (m, k: string) => (Object.prototype.hasOwnProperty.call(vars, k) ? enc(vars[k] ?? "") : m));
}

/** Plain text with values filled in, then HTML-escaped as a whole. */
const textOut = (s: string, vars: Vars) => escapeHtml(fill(s, vars));

/** Rich text: clean → fill (values escaped) → clean again with email spacing added. */
function richOut(html: string, vars: Vars, accent: string): string {
  const filled = fill(cleanRich(html), vars, escapeHtml);
  return sanitizeHtml(filled, {
    ...STRICT,
    // Stored text already lost http: links (STRICT); after filling, an http: href can only be the
    // recipient's own {link} (other tokens are refused in hrefs on save), e.g. a local dev origin.
    allowedSchemes: ["https", "http", "mailto"],
    allowedStyles: {
      "*": {
        ...STRICT.allowedStyles!["*"],
        margin: [/^[0-9 px]+$/],
        "padding-left": [/^\d+px$/],
        "text-decoration": [/^underline$/],
      },
    },
    transformTags: {
      p: (tag, attribs) => ({ tagName: tag, attribs: { ...attribs, style: joinStyle(attribs.style, "margin:0 0 12px") } }),
      ul: (tag, attribs) => ({ tagName: tag, attribs: { ...attribs, style: joinStyle(attribs.style, "margin:0 0 12px;padding-left:24px") } }),
      ol: (tag, attribs) => ({ tagName: tag, attribs: { ...attribs, style: joinStyle(attribs.style, "margin:0 0 12px;padding-left:24px") } }),
      a: (tag, attribs) => ({ tagName: tag, attribs: { ...attribs, style: joinStyle(`color:${accent};text-decoration:underline`, attribs.style) } }),
    },
  });
}

const joinStyle = (a: string | undefined, b: string | undefined) => [a, b].filter(Boolean).join(";");

// ---------------------------------------------------------------- render

const FONTS = {
  sans: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,'Noto Sans Armenian',sans-serif",
  serif: "Georgia,'Times New Roman','Noto Serif Armenian',serif",
} as const;
const HEADING_PX = { lg: 24, md: 20, sm: 17 } as const;
const TEXT_PX = { md: 15, sm: 13 } as const;
const INNER = 520; // 600px card minus 40px padding each side
const PAD = "0 40px";

export interface RenderInput {
  subject: string;
  design: Design;
  vars: Vars;
  /** Recipient kind for `show: new|existing` blocks. Omitted → every block is shown. */
  audience?: Audience;
  /** Items for the `list` block (attestation: the recipient's tests). */
  list?: string[];
}

export function renderEmail({ subject, design, vars, audience, list = [] }: RenderInput): { subject: string; html: string; text: string; linkAdded: boolean } {
  const { settings } = design;
  const font = FONTS[settings.font] ?? FONTS.sans;
  const accent = firstAccent(design);
  const blocks = design.blocks.filter((b) => !audience || b.show === "all" || b.show === audience);

  const rows: string[] = [];
  let prev: BlockType | null = null;
  for (const b of blocks) {
    if (b.type !== "header" && (prev === null || prev === "header")) rows.push(spacerRow(32));
    rows.push(blockRow(b, vars, list, accent));
    prev = b.type;
  }
  if (prev !== null && prev !== "header") rows.push(spacerRow(24));

  // The {link} must always reach the recipient (a one-time set-password link has no other way in):
  // if the design dropped or hid it for this audience, add it as a plain line.
  const link = safeUrl(vars.link ?? "") || trustedLink(vars.link ?? "", vars);
  const linkAdded = !!link && !rows.some((r) => hasVisibleLink(r, escapeHtml(link)));
  if (linkAdded) {
    rows.push(`<tr><td style="padding:0 40px 24px;font-size:14px;line-height:1.6;color:#374151;word-break:break-all"><a href="${escapeHtml(link)}" target="_blank" style="color:${accent}">${escapeHtml(link)}</a></td></tr>`);
  }

  const subj = fill(subject, vars).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  const html = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(subj)}</title></head>
<body style="margin:0;padding:0;background:${settings.background};font-family:${font}" bgcolor="${settings.background}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${settings.background}" style="background:${settings.background}">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="${settings.contentBackground}" style="width:100%;max-width:600px;background:${settings.contentBackground};border-radius:12px;overflow:hidden;font-family:${font}">
${rows.join("\n")}
</table>
<p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#9ca3af;font-family:${font}">${FIXED_FOOTER}</p>
</td></tr>
</table>
</body>
</html>`;
  return { subject: subj, html, text: htmlToText(html), linkAdded };
}

/** Does `html` hold an anchor to `href` with some visible text (not an empty or "." link)? */
function hasVisibleLink(html: string, href: string): boolean {
  const needle = `href="${href}"`;
  for (let i = html.indexOf(needle); i !== -1; i = html.indexOf(needle, i + 1)) {
    const open = html.indexOf(">", i);
    const close = html.indexOf("</a>", open);
    if (open === -1 || close === -1) continue;
    const text = html.slice(open + 1, close).replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/[\s.]/g, "");
    if (text.length >= 2) return true;
  }
  return false;
}

/** Always added below the card; editors can't remove it, so a recipient can tell where the email came from. */
export const FIXED_FOOTER = 'Sent via Dasavandir · <a href="https://dasavandir.org" style="color:#9ca3af">dasavandir.org</a>';

/** Gmail clips an email over ~102 KB, hiding everything after the cut (often the button). */
export const MAX_HTML_BYTES = 90_000;

/** Plain-text alternative from our own rendered HTML (HTML-only mail scores worse with spam filters). */
export function htmlToText(html: string): string {
  const body = html.replace(/^[\s\S]*?<body[^>]*>/i, "").replace(/<\/body>[\s\S]*$/i, "");
  return body
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const l = label.replace(/<[^>]+>/g, "").trim();
      const h = href.replace(/&amp;/g, "&");
      return !l || l.replace(/&amp;/g, "&") === h ? h : `${l} (${h})`;
    })
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|h1|tr|ul|ol)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .split("\n").map((l) => l.trim()).filter((l, i, a) => l || (i > 0 && a[i - 1])).join("\n").trim();
}

/** Links in text take the colour of the first button (else the header bar, else brand orange). */
function firstAccent(d: Design): string {
  const btn = d.blocks.find((b) => b.type === "button");
  if (btn && btn.type === "button") return btn.color;
  const hdr = d.blocks.find((b) => b.type === "header");
  if (hdr && hdr.type === "header") return hdr.color;
  return "#EC5328";
}

const spacerRow = (h: number) => `<tr><td style="height:${h}px;line-height:${h}px;font-size:0">&nbsp;</td></tr>`;

function blockRow(b: Block, vars: Vars, list: string[], accent: string): string {
  switch (b.type) {
    case "header": {
      const logo = safeImage(fill(b.logoUrl, vars).trim());
      const inner = logo
        ? `<img src="${escapeHtml(logo)}" alt="${textOut(b.text, vars)}" width="${b.logoWidth}" style="display:inline-block;width:${b.logoWidth}px;max-width:100%;height:auto;border:0">`
        : `<p style="margin:0;color:${b.textColor};font-size:22px;font-weight:700;line-height:1.3">${textOut(b.text, vars)}</p>`;
      return `<tr><td align="${b.align}" bgcolor="${b.color}" style="background:${b.color};padding:28px 40px;text-align:${b.align}">${inner}</td></tr>`;
    }
    case "heading": {
      const px = HEADING_PX[b.size] ?? 24;
      return `<tr><td style="padding:${PAD};text-align:${b.align}"><h1 style="margin:0 0 16px;font-size:${px}px;line-height:1.3;font-weight:700;color:${b.color}">${textOut(b.text, vars)}</h1></td></tr>`;
    }
    case "text": {
      const px = TEXT_PX[b.size] ?? 15;
      return `<tr><td style="padding:${PAD};text-align:${b.align};font-size:${px}px;line-height:1.6;color:${b.color}">${richOut(b.html, vars, accent)}</td></tr>`;
    }
    case "image": {
      const src = safeImage(fill(b.url, vars));
      if (!src) return "";
      const w = Math.round((INNER * b.width) / 100);
      let img = `<img src="${escapeHtml(src)}" alt="${textOut(b.alt, vars)}" width="${w}" style="display:inline-block;width:100%;max-width:${w}px;height:auto;border:0;border-radius:6px">`;
      const href = urlOut(b.href, vars);
      if (href) img = `<a href="${escapeHtml(href)}" target="_blank">${img}</a>`;
      return `<tr><td align="${b.align}" style="padding:0 40px 16px;text-align:${b.align}">${img}</td></tr>`;
    }
    case "button": {
      const href = urlOut(b.url, vars);
      const label = textOut(b.label, vars);
      if (!href || !label) return "";
      return `<tr><td align="${b.align}" style="padding:4px 40px 20px;text-align:${b.align}"><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${b.align}" style="margin:0"><tr><td bgcolor="${b.color}" style="background:${b.color};border-radius:8px"><a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;padding:14px 28px;color:${b.textColor};text-decoration:none;font-size:15px;font-weight:600;line-height:1.2">${label}</a></td></tr></table></td></tr>`;
    }
    case "list": {
      if (!list.length) return "";
      const items = list.map((s) => `<li style="margin:0 0 4px">${escapeHtml(s)}</li>`).join("");
      return `<tr><td style="padding:${PAD}"><ul style="margin:0 0 16px;padding-left:22px;font-size:15px;line-height:1.6;color:${b.color}">${items}</ul></td></tr>`;
    }
    case "divider":
      return `<tr><td style="padding:8px 40px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid ${b.color};font-size:0;line-height:0;height:1px">&nbsp;</td></tr></table></td></tr>`;
    case "spacer":
      return spacerRow(b.height);
  }
}

/** Sample values for previews and test sends. */
export function sampleVars(kind: TemplateKind): Vars {
  return Object.fromEntries(KIND_INFO[kind].variables.map((v) => [v.token, v.sample]));
}

export function sampleList(kind: TemplateKind): string[] {
  return KIND_INFO[kind].list ? ["Մաթեմատիկա — 90 րոպե", "Ֆիզիկա"] : [];
}

/** Problems worth telling the editor about before they save (rendered with sample values). */
export function designWarnings(kind: TemplateKind, subject: string, design: Design): string[] {
  const out: string[] = [];
  const audiences: (Audience | undefined)[] = KIND_INFO[kind].audiences ? ["new", "existing"] : [undefined];
  for (const audience of audiences) {
    const r = renderEmail({ subject, design, vars: sampleVars(kind), audience, list: sampleList(kind) });
    const who = audience === "new" ? " for teachers without an account" : audience === "existing" ? " for teachers who already have an account" : "";
    if (r.linkAdded) out.push(`No button or link uses {link}${who}. The link will be added as a plain line at the bottom.`);
  }
  if (design.blocks.some((b) => b.type === "text" && /<a(?![^>]*\bhref=)[^>]*>/i.test(cleanRich(b.html)))) {
    out.push("Some text links were removed because their address isn't https:// or mailto:. Edit the link and use a full https:// address.");
  }
  return out;
}

/** The largest render (with sample values) — used to refuse designs Gmail would clip. */
export function renderedBytes(kind: TemplateKind, subject: string, design: Design): number {
  const audiences: (Audience | undefined)[] = KIND_INFO[kind].audiences ? ["new", "existing"] : [undefined];
  let max = 0;
  for (const audience of audiences) {
    const r = renderEmail({ subject, design, vars: sampleVars(kind), audience, list: sampleList(kind) });
    max = Math.max(max, new TextEncoder().encode(r.html).length);
  }
  return max;
}

/** Variables for one attestation invitation: {name} is the roster's name, else the profile's, else empty. */
export function attestationInviteVars(i: { email: string; rosterName?: string | null; profileName?: string | null; subjects: string[]; link: string }): Vars {
  return { name: (i.rosterName || i.profileName || "").trim(), email: i.email, subjects: i.subjects.join(", "), link: i.link };
}
