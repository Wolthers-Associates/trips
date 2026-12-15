import "server-only";
import { GoogleGenAI } from "@google/genai";
import { baseAudioType, geminiAudioType } from "@/lib/notes/audio-format";
import { parseLiveReply, type LiveReply } from "@/lib/notes/live";

// The fast model, by its alias: a 15-second slice has to come back well inside the next 15 seconds.
export const LIVE_MODEL = "gemini-flash-latest";

/** Under the route's 60 seconds; a slice later than this is no use live anyway. */
const TIMEOUT_MS = 25_000;

export const LIVE_INSTRUCTIONS = [
  "This is a 15-second slice of a meeting between coffee buyers and a coffee supplier, recorded live. Reply in JSON.",
  '"lines": what is said, word for word, one item per sentence or short turn. Any language may be spoken, and several in the same conversation (often Portuguese, English, Spanish or Chinese): write each line in the language it was said in, and start a new line when the language changes. Give each line its language as a two-letter code in "lang". For every line not in English, put an English translation in "english"; for English lines, leave "english" empty. Do not summarise or correct. Leave out [inaudible] parts and filler. No speaker names.',
  '"points": anything a coffee buyer would want in their meeting notes from this slice (a figure, a price, a volume, a date, a quality remark, a problem, a promise or a next step), each as one short English sentence, under the section of the note it belongs to. Use a section title from the list given, exactly as written; only when none fits, a new title of one to three words. Do not repeat a point already suggested. Most slices have no points: then the list is empty.',
  "The slice may start or end in the middle of a sentence: the lines heard just before it are given so you can follow; do not write them again.",
  "If nobody speaks, both lists are empty.",
].join("\n\n");

const SCHEMA = {
  type: "object",
  properties: {
    lines: {
      type: "array",
      items: {
        type: "object",
        properties: {
          lang: { type: "string", description: "Two-letter language code of the line, e.g. pt, en, es" },
          text: { type: "string" },
          english: { type: "string", description: "English translation; empty when the line is in English" },
        },
        required: ["lang", "text", "english"],
      },
    },
    points: {
      type: "array",
      items: {
        type: "object",
        properties: {
          section: { type: "string" },
          text: { type: "string" },
        },
        required: ["section", "text"],
      },
    },
  },
  required: ["lines", "points"],
};

export interface LiveContext {
  /** The note's section titles, in order. */
  sections: string[];
  /** The last lines heard before this slice, in the language spoken. */
  before: string[];
  /** Points already suggested in this meeting. */
  suggested: string[];
}

export type LiveResult = { status: "done"; reply: LiveReply } | { status: "failed" };

function contextText(c: LiveContext): string {
  const quote = (s: string) => `"${s.replace(/"/g, "'")}"`;
  return [
    c.sections.length ? `Section titles in the note: ${c.sections.map(quote).join(", ")}.` : "The note has no sections yet.",
    c.before.length ? `Heard just before this slice:\n${c.before.join("\n")}` : "This is the first slice.",
    c.suggested.length ? `Points already suggested:\n${c.suggested.map((p) => `- ${p}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Sends one live slice to Gemini; what was said, in English too, and what is worth noting. Never throws. */
export async function transcribeLive(audio: Uint8Array, mimeType: string, context: LiveContext): Promise<LiveResult> {
  const base = baseAudioType(mimeType);
  if (!base) {
    console.error("Live transcript: unsupported audio type", mimeType);
    return { status: "failed" };
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("Live transcript: GEMINI_API_KEY is not set");
    return { status: "failed" };
  }
  try {
    const client = new GoogleGenAI({ apiKey });
    const interaction = await client.interactions.create(
      {
        model: LIVE_MODEL,
        // Google doesn't keep the meeting for later retrieval.
        store: false,
        // The least thinking this alias takes: the newest fast models refuse "minimal" with a 400.
        generation_config: { thinking_level: "low" },
        response_format: { type: "text", mime_type: "application/json", schema: SCHEMA },
        input: [
          { type: "text", text: LIVE_INSTRUCTIONS },
          { type: "text", text: contextText(context) },
          { type: "audio", data: Buffer.from(audio).toString("base64"), mime_type: geminiAudioType(base) },
        ],
      },
      // No retry: the next slice is 15 seconds away, and the browser sends this one again with it.
      { timeout_ms: TIMEOUT_MS, retries: { strategy: "none" } },
    );
    const text = (interaction.output_text ?? "").trim();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      console.error("Live transcript: Gemini's reply isn't JSON");
      return { status: "failed" };
    }
    const reply = parseLiveReply(json);
    if (!reply) {
      console.error("Live transcript: Gemini's reply hasn't the expected shape");
      return { status: "failed" };
    }
    return { status: "done", reply };
  } catch (e) {
    console.error("Live transcript failed:", e instanceof Error ? e.message : "unknown error");
    return { status: "failed" };
  }
}
