import sanitizeHtml from "sanitize-html";

/**
 * Sanitisers for learner-authored discussion content. Uses sanitize-html (pure JS)
 * rather than isomorphic-dompurify: the latter loads jsdom, which fails to load on
 * Vercel and crashes any route that imports it (bare HTML 500).
 *
 * No attributes are allowed at all, so event handlers (onclick=…), style and
 * javascript:/data: URLs cannot survive; <script>/<style> are dropped with their content.
 */
const PLAIN: sanitizeHtml.IOptions = { allowedTags: [], allowedAttributes: {} };

const RICH: sanitizeHtml.IOptions = {
  allowedTags: ["b", "i", "em", "strong", "p", "br"],
  allowedAttributes: {},
  allowedSchemes: [],
};

export const sanitizeDiscussionTitle = (s: string) => sanitizeHtml(s ?? "", PLAIN);
export const sanitizeDiscussionBody = (s: string) => sanitizeHtml(s ?? "", RICH);
