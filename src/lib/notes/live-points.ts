import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { parsePoints, type LivePointIn, type SaidLine } from "./live";

/** Under the route's 60 seconds; the lines go again with the next ones if it takes longer. */
const TIMEOUT_MS = 45_000;

export const POINTS_SYSTEM = [
  "You help a coffee buyer take notes during a meeting with a coffee supplier. You get what was just said, typed up live: each line with its speaker's number, its language and, when it wasn't said in the language being read, a translation. Typing up live makes mistakes, so trust neither a name nor a figure that makes no sense.",
  'Pick out what a coffee buyer would want in their meeting notes: a figure, a price, a volume, a date, a quality remark, a problem, a promise or a next step. Write each as one short sentence in English, whatever was spoken, with its figures and units as said. Put each under the section of the note it belongs to: "section" is one of the titles given, exactly as written; only when none fits, a new title of one to three words.',
  "Only what was said in the new lines counts; the earlier lines are there so you can follow. Do not repeat a point already suggested, also not in other words. Greetings, small talk and half sentences are no points. Often there is nothing: then the list is empty.",
].join("\n\n");

const SCHEMA = {
  type: "object",
  properties: {
    points: {
      type: "array",
      items: {
        type: "object",
        properties: { section: { type: "string" }, text: { type: "string" } },
        required: ["section", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["points"],
  additionalProperties: false,
};

export interface PointsContext {
  /** The note's section titles, in order. */
  sections: string[];
  /** The lines just before the new ones. */
  before: SaidLine[];
  /** The new lines. */
  lines: SaidLine[];
  /** Points already suggested in this meeting. */
  suggested: string[];
}

const said = (l: SaidLine) => `${l.speaker ? `Speaker ${l.speaker}` : "Speaker"} (${l.lang}): ${l.text}${l.translation ? ` [Translation: ${l.translation}]` : ""}`;

/** The message: what the note has, what came before, and the new lines last. */
export function pointsMessage(c: PointsContext): string {
  const quote = (s: string) => `"${s.replace(/"/g, "'")}"`;
  return [
    c.sections.length ? `Section titles in the note: ${c.sections.map(quote).join(", ")}.` : "The note has no sections yet.",
    c.suggested.length ? `Points already suggested:\n${c.suggested.map((p) => `- ${p}`).join("\n")}` : "",
    c.before.length ? `Earlier lines:\n${c.before.map(said).join("\n")}` : "",
    `New lines:\n${c.lines.map(said).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export type PointsResult = { status: "done"; points: LivePointIn[] } | { status: "failed" };

/** What is worth noting in the new lines, by Claude. Never throws. */
export async function livePoints(context: PointsContext): Promise<PointsResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("Live suggestions: ANTHROPIC_API_KEY is not set");
    return { status: "failed" };
  }
  try {
    const client = new Anthropic({ apiKey });
    // No retry: the same lines go again with the next ones.
    const message = await client.beta.messages.create(
      {
        model: "claude-opus-5-5",
        max_tokens: 8_000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
        system: POINTS_SYSTEM,
        messages: [{ role: "user", content: pointsMessage(context) }],
      },
      { timeout: TIMEOUT_MS, maxRetries: 0 },
    );
    if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") {
      console.error("Live suggestions: no answer,", message.stop_reason);
      return { status: "failed" };
    }
    const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // Said below.
    }
    const points = parsePoints(json);
    if (!points) {
      console.error("Live suggestions: the answer isn't a list of points");
      return { status: "failed" };
    }
    return { status: "done", points };
  } catch (e) {
    console.error("Live suggestions failed:", e instanceof Anthropic.APIError ? `API error: ${e.message}` : e instanceof Error ? e.message : e);
    return { status: "failed" };
  }
}
