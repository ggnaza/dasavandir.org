// Built-in invitation emails (ADR-0015), written as block designs so they render
// through the same path as edited ones. These are what sends until someone saves a
// template, and what "Reset to default" restores. Pure — type-only import.
import type { Block, Design, TemplateKind } from "./email-template";

const ORANGE = "#EC5328";
const INK = "#111827";
const BODY = "#374151";
const MUTED = "#6b7280";

const header = (): Block => ({ type: "header", id: "header", show: "all", text: "Dasavandir.org", logoUrl: "", logoWidth: 160, color: ORANGE, textColor: "#ffffff", align: "left" });
const footer = (html: string): Block[] => [
  { type: "divider", id: "footer-line", show: "all", color: "#f0f0f0" },
  { type: "text", id: "footer", show: "all", html, color: "#9ca3af", size: "sm", align: "left" },
];
const settings = (): Design["settings"] => ({ background: "#f4f4f5", contentBackground: "#ffffff", font: "sans" });

export interface DefaultTemplate {
  subject: string;
  design: Design;
}

export function defaultTemplate(kind: TemplateKind): DefaultTemplate {
  switch (kind) {
    case "course_invite":
      return {
        subject: 'You\'re invited to "{course}"',
        design: {
          version: 1,
          settings: settings(),
          blocks: [
            header(),
            { type: "heading", id: "title", show: "all", text: "You've been invited!", size: "lg", color: INK, align: "left" },
            { type: "text", id: "body", show: "all", html: "<p>Hi {name},</p><p>You have been invited to enroll in <strong>{course}</strong>. Create your free account to start learning.</p>", color: BODY, size: "md", align: "left" },
            { type: "button", id: "cta", show: "all", label: "Accept invitation →", url: "{link}", color: ORANGE, textColor: "#ffffff", align: "left" },
            ...footer('<p>After signing up with <strong>{email}</strong> you will be automatically enrolled in the course.<br>Built by <a href="https://dasavandir.org">Teach For Armenia</a></p>'),
          ],
        },
      };
    case "course_enrolled":
      return {
        subject: 'You\'ve been enrolled in "{course}"',
        design: {
          version: 1,
          settings: settings(),
          blocks: [
            header(),
            { type: "heading", id: "title", show: "all", text: "You're enrolled!", size: "lg", color: INK, align: "left" },
            { type: "text", id: "body", show: "all", html: "<p>Hi {name},</p><p>You have been enrolled in <strong>{course}</strong>. Click below to start learning.</p>", color: BODY, size: "md", align: "left" },
            { type: "button", id: "cta", show: "all", label: "Go to course →", url: "{link}", color: ORANGE, textColor: "#ffffff", align: "left" },
            ...footer('<p>Built by <a href="https://dasavandir.org">Teach For Armenia</a></p>'),
          ],
        },
      };
    case "attestation_invite":
      return {
        subject: "Հրավեր՝ կամավոր ատեստավորման թեստերի | dasavandir.org",
        design: {
          version: 1,
          settings: settings(),
          blocks: [
            header(),
            { type: "heading", id: "title", show: "all", text: "Կամավոր ատեստավորման թեստեր", size: "md", color: INK, align: "left" },
            { type: "text", id: "intro", show: "all", html: "<p>Բարև Ձեզ,</p><p>Դուք հրավիրված եք հանձնելու հետևյալ թեստ(եր)ը՝</p>", color: BODY, size: "md", align: "left" },
            { type: "list", id: "tests", show: "all", color: INK },
            { type: "text", id: "action-new", show: "new", html: "<p>Սեղմեք ստորև՝ գաղտնաբառ ստեղծելու համար։ Դրանից հետո կտեսնեք Ձեր թեստերը և կարող եք սկսել։</p>", color: BODY, size: "md", align: "left" },
            { type: "text", id: "action-existing", show: "existing", html: "<p>Մուտք գործեք dasavandir.org Ձեր հաշվով. Ձեր թեստերը կլինեն «Attestation» բաժնում։</p>", color: BODY, size: "md", align: "left" },
            { type: "button", id: "cta-new", show: "new", label: "Ստեղծել գաղտնաբառ և սկսել →", url: "{link}", color: ORANGE, textColor: "#ffffff", align: "left" },
            { type: "button", id: "cta-existing", show: "existing", label: "Բացել թեստերը →", url: "{link}", color: ORANGE, textColor: "#ffffff", align: "left" },
            { type: "text", id: "note-new", show: "new", html: "<p>Ձեր հաշիվը՝ {email}։ Հղումը միանգամյա է և ժամանակավոր։ Եթե այն չաշխատի, խնդրեք համակարգողին կրկին ուղարկել հրավերը։</p>", color: MUTED, size: "sm", align: "left" },
            { type: "text", id: "note-existing", show: "existing", html: "<p>Ձեր հաշիվը՝ {email}։ Եթե մոռացել եք գաղտնաբառը, մուտքի էջում ընտրեք «Forgot password?»։</p>", color: MUTED, size: "sm", align: "left" },
            ...footer('<p>Teach For Armenia · <a href="https://dasavandir.org">dasavandir.org</a></p>'),
          ],
        },
      };
  }
}
