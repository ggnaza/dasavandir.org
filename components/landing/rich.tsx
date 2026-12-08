import { Fragment, type ReactNode } from "react";

/**
 * Tiny, safe formatting for admin-written website texts (no HTML is ever injected):
 *   **bold**   *italic*   ==orange highlight==   [link text](/path or https://…)
 * A line break in the text becomes a line break on the page.
 * Anything that isn't valid markup is shown as plain text.
 */
const TOKEN = /(\*\*[^*]+?\*\*|==[^=]+?==|\*[^*\s][^*]*?\*|\[[^\]]+?\]\([^)\s]+?\))/g;
const SAFE_HREF = /^(\/[^\s]*|#[a-z0-9-]+|https?:\/\/[^\s]+|mailto:[^\s]+)$/i;

export const ACCENT = "#EF5F10";

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  const re = new RegExp(TOKEN.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const tok = m[0];
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const k = `${keyBase}-${i++}`;
    if (tok.startsWith("**")) out.push(<strong key={k} className="font-black">{inline(tok.slice(2, -2), k)}</strong>);
    else if (tok.startsWith("==")) out.push(<span key={k} style={{ color: ACCENT }}>{inline(tok.slice(2, -2), k)}</span>);
    else if (tok.startsWith("[")) {
      const mm = tok.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      const href = mm?.[2] ?? "";
      if (mm && SAFE_HREF.test(href)) {
        const external = /^https?:/i.test(href);
        out.push(
          <a key={k} href={href} className="underline decoration-2 underline-offset-4 hover:opacity-80" {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {inline(mm[1], k)}
          </a>,
        );
      } else out.push(tok);
    } else out.push(<em key={k}>{inline(tok.slice(1, -1), k)}</em>);
    last = at + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Render a formatted text. Returns null for an empty string. */
export function Rich({ text }: { text: string }) {
  if (!text) return null;
  const lines = text.split(/\r?\n/);
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {inline(line, `l${i}`)}
        </Fragment>
      ))}
    </>
  );
}

/** Strip the formatting marks (for alt text, aria labels, etc.). */
export function plain(text: string): string {
  return text
    .replace(/\*\*([^*]+?)\*\*/g, "$1")
    .replace(/==([^=]+?)==/g, "$1")
    .replace(/\[([^\]]+?)\]\([^)\s]+?\)/g, "$1")
    .replace(/\*([^*\s][^*]*?)\*/g, "$1");
}
