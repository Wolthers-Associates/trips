import "server-only";
import { GoogleGenAI } from "@google/genai";
import { baseAudioType, geminiAudioType } from "@/lib/notes/audio-format";
import type { Transcription } from "@/lib/notes/transcribe";

const MODEL = "gemini-4-hydrogen";

/** Under the route's 300 seconds, so a call that hangs ends here as failed, and is saved as such. */
const TIMEOUT_MS = 240_000;

const INSTRUCTIONS =
  'Type up this recording of a meeting with a coffee supplier, word for word, in the language spoken (often Portuguese, English or Spanish). Do not translate, summarise or correct anything. Start a new line each time the speaker changes, beginning with "Speaker 1:", "Speaker 2:" and so on. Write [inaudible] for anything you cannot make out. Reply with the transcript only, with no preamble. If nobody speaks in the recording, reply with exactly: [[EMPTY]]';

/** Sends one recording part (inline, under 20 MB) to Gemini and returns what was said. Never throws: any failure is `failed`. */
export async function transcribeAudio(audio: Uint8Array, mimeType: string): Promise<Transcription> {
  const base = baseAudioType(mimeType);
  if (!base) {
    console.error("Recording transcript: unsupported audio type", mimeType);
    return { status: "failed" };
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("Recording transcript: GEMINI_API_KEY is not set");
    return { status: "failed" };
  }
  try {
    const client = new GoogleGenAI({ apiKey });
    const interaction = await client.interactions.create(
      {
        model: MODEL,
        // Google doesn't keep the meeting (the audio and its transcript) for later retrieval.
        store: false,
        input: [
          { type: "text", text: INSTRUCTIONS },
          { type: "audio", data: Buffer.from(audio).toString("base64"), mime_type: geminiAudioType(base) },
        ],
      },
      // No retry: a retry after a long wait could pass the route's limit; "Try again" is the retry.
      { timeout_ms: TIMEOUT_MS, retries: { strategy: "none" } },
    );
    const text = (interaction.output_text ?? "").trim();
    if (!text) {
      console.error("Recording transcript: Gemini replied with no text");
      return { status: "failed" };
    }
    if (text === "[[EMPTY]]") return { status: "empty" };
    return { status: "done", text };
  } catch (e) {
    console.error("Recording transcript failed:", e instanceof Error ? e.message : "unknown error");
    return { status: "failed" };
  }
}
