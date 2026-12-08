/**
 * Server side of PDF test import (ADR-0012): read a few rendered test pages with
 * Claude and return the questions that start on the "main" pages.
 *
 * Questions only. The model is told never to give answers, and the schema has no
 * field for one; keys come from the mechanical key importer.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { anthropicApiKey } from "@/lib/ai-keys";
import type { AnswerType } from "@/lib/attestation-core";
import type {
  ExtractedPassage,
  ExtractedQuestion,
} from "@/lib/attestation-pdf-import";

export const PDF_IMPORT_MODEL = "claude-opus-5-5";

const choice = z.object({ id: z.string(), text: z.string() });

export const extractionSchema = z.object({
  passages: z.array(
    z.object({
      ref: z
        .string()
        .describe(
          "Short id you choose, e.g. P1; questions point at it with passage_ref",
        ),
      label: z
        .string()
        .nullable()
        .describe("Heading printed above the passage, or null"),
      body: z.string().describe("Full passage text, Markdown + KaTeX"),
    }),
  ),
  questions: z.array(
    z.object({
      number: z
        .string()
        .describe('Question number exactly as printed, e.g. "12" or "29.1"'),
      // A plain string: the SDK's JSON-schema transform does not keep enums, and an
      // unexpected type should flag one question (mergeChunks), not fail the chunk.
      answer_type: z
        .string()
        .describe("One of: single, multi, order, match, numeric, short_text"),
      prompt: z.string(),
      options: z.array(choice),
      match_slots: z.array(choice),
      passage_ref: z.string().nullable(),
      needs_figure: z.boolean(),
      figure_description: z.string().nullable(),
      uncertain: z.boolean(),
      uncertainty_note: z.string().nullable(),
    }),
  ),
});

export type Extraction = z.infer<typeof extractionSchema>;

const SYSTEM = `You transcribe printed school exam pages (mostly Armenian; also Russian, English, German, French) into structured data for an online test platform. Accuracy of every letter, digit and symbol matters more than anything else: teachers will take this test and it is graded automatically.

Rules:
- Transcribe; never translate, paraphrase, correct, summarise or solve. Keep the original language, spelling and punctuation, including mistakes in the source.
- Never state, guess or hint at a correct answer. There is no field for answers.
- If the page marks a correct answer (a tick, circle, highlight, bold or underline on one choice, or handwriting), do NOT reproduce that mark; transcribe the choice plainly and set uncertain with the note "page has answer marks".
- Text format: Markdown. Math, chemistry and physics notation in KaTeX: $...$ inline, $$...$$ for display (e.g. $\\frac{3T}{4}$, $270^\\circ$, $\\text{H}_2\\text{SO}_4$, $10\\ \\text{м/с}^2$). Keep plain words outside math. Underlined text: <u>...</u>; italics: *...*; bold: **...**. Tables: Markdown tables.
- options: the answer choices with their printed labels as id ("1", "2", "ա", "A", "a" — exactly as printed, without brackets or dots) and their text. A choice that is only a picture: text "" and set needs_figure.
- answer_type:
  single = choose exactly one option;
  multi = choose several options (e.g. "choose all correct", "which statements are true");
  order = put the options in a sequence;
  match = connect items of one list to items of another: put the list being matched FROM (usually lettered А/Б/В, A/B/C or ա/բ/գ) in match_slots and the list matched TO (usually numbered) in options;
  numeric = the answer is a number written by the test taker;
  short_text = the answer is a word or short phrase written by the test taker.
  For numeric and short_text, options and match_slots are [].
- A shared text, table or instructions used by several questions ("Read the text and answer questions 5–9") is a passage: put it in passages once and set passage_ref on each question that uses it. Do not copy it into the prompts.
- Diagrams, graphs, circuits, maps, drawings or photos that cannot be written as text or a table: needs_figure = true and a one-sentence figure_description of what the picture shows (do not describe the answer). Write everything else of the question normally.
- uncertain = true, with a short uncertainty_note, whenever any character, number, sign, subscript or label is hard to read or ambiguous. Prefer flagging over guessing silently.
- Sub-questions with their own number (e.g. 29.1, 29.2) are separate questions; put the shared stem of 29 in a passage.`;

export interface PageImage {
  page: number;
  role: "main" | "context";
  /** base64 JPEG, no data: prefix */
  data: string;
}

export class ExtractionError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ExtractionError";
  }
}

export async function extractQuestions(
  pages: PageImage[],
  subject: string | null,
  signal?: AbortSignal,
): Promise<{
  passages: ExtractedPassage[];
  questions: ExtractedQuestion[];
  usage: { input: number; output: number };
}> {
  const apiKey = anthropicApiKey();
  if (!apiKey)
    throw new ExtractionError(
      "AI is not configured on this server (ANTHROPIC_API_KEY is missing)",
      false,
    );
  // One retry and a 270 s cap keep a slow call inside the route's 300 s limit, so the
  // browser never sees a platform timeout and pays for the same pages twice.
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 270_000 });

  const main = pages.filter((p) => p.role === "main").map((p) => p.page);
  const content: Anthropic.ContentBlockParam[] = [];
  for (const p of [...pages].sort((a, b) => a.page - b.page)) {
    content.push({
      type: "text",
      text:
        p.role === "main"
          ? `Page ${p.page} (MAIN)`
          : `Page ${p.page} (context only)`,
    });
    content.push({
      type: "image",
      source: { type: "base64", media_type: "image/jpeg", data: p.data },
    });
  }
  content.push({
    type: "text",
    text:
      `${subject ? `Subject: ${subject}.\n` : ""}` +
      `Return every question whose number is printed on the MAIN page${main.length > 1 ? "s" : ""} ${main.join(", ")}, complete even if it continues onto a context page. ` +
      `Do not return questions that begin on a context page. Include a passage when a returned question uses it, even if the passage is printed on a context page. ` +
      `If the main pages hold no questions (cover page, instructions), return empty lists.`,
  });

  const stream = client.messages.stream(
    {
      model: PDF_IMPORT_MODEL,
      max_tokens: 32000,
      thinking: { type: "adaptive" },
      // SDK 0.94's zod helper is typed against zod v3 but converts with zod/v4 at runtime,
      // so it needs a v4 schema; the cast only bridges its stale .d.ts.
      output_config: {
        effort: "medium",
        format: zodOutputFormat(extractionSchema as never),
      },
      system: SYSTEM,
      messages: [{ role: "user", content }],
    },
    // The browser's Stop button aborts the request; stop paying for the stream too.
    { signal },
  );

  let message: Anthropic.Message;
  try {
    message = await stream.finalMessage();
  } catch (e) {
    if (signal?.aborted) throw new ExtractionError("Stopped", false);
    if (e instanceof Anthropic.RateLimitError)
      throw new ExtractionError(
        "The AI service is busy. Try this part again in a minute.",
        true,
      );
    if (e instanceof Anthropic.AuthenticationError)
      throw new ExtractionError(
        "The AI key on this server was rejected",
        false,
      );
    if (e instanceof Anthropic.BadRequestError)
      throw new ExtractionError(
        `The AI service rejected the request: ${e.message}`,
        false,
      );
    if (e instanceof Anthropic.APIError)
      throw new ExtractionError(
        `The AI service failed (${e.status ?? "network"}). Try this part again.`,
        true,
      );
    throw e;
  }

  // Anything but a normal finish is final for these pages: retrying would pay for the same result.
  if (message.stop_reason === "refusal")
    throw new ExtractionError(
      "The AI declined to read these pages. Add these questions by hand.",
      false,
    );
  if (message.stop_reason === "max_tokens")
    throw new ExtractionError(
      "These pages produced too much text to read in one go",
      false,
    );
  if (message.stop_reason !== "end_turn")
    throw new ExtractionError(
      `The AI stopped early (${message.stop_reason ?? "unknown"})`,
      false,
    );

  const text = message.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("");
  let parsed: Extraction;
  try {
    parsed = extractionSchema.parse(JSON.parse(text));
  } catch {
    throw new ExtractionError(
      "The AI reply could not be read. Try this part again.",
      true,
    );
  }

  return {
    passages: parsed.passages,
    // mergeChunks re-checks answer_type and flags anything unexpected.
    questions: parsed.questions.map((q) => ({
      ...q,
      answer_type: q.answer_type.trim().toLowerCase() as AnswerType,
    })),
    usage: {
      input: message.usage.input_tokens,
      output: message.usage.output_tokens,
    },
  };
}
