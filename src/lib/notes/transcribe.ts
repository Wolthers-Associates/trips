import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export type Transcription = { status: "done"; text: string } | { status: "empty" } | { status: "failed" };

const SYSTEM =
  "You type up photos taken during meetings with coffee suppliers: whiteboards, handwritten pages, printed sheets and hand-drawn charts. Write out every word, number and label you can see, in the language it is written in, keeping its line breaks and the order a reader would follow. For a chart, give its title, the axis labels and every number or label shown. Do not summarise, translate, correct or add anything. Write [unreadable] for anything you cannot read. Reply with the text only, with no preamble. If the photo has no text at all, reply with exactly: [[EMPTY]]";

/** Sends one JPEG to Claude and returns what is written on it. Never throws: any failure is `failed`. */
export async function transcribePhoto(jpeg: Uint8Array): Promise<Transcription> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("Photo reading: ANTHROPIC_API_KEY is not set");
    return { status: "failed" };
  }
  try {
    const client = new Anthropic({ apiKey });
    // No retry: 50 s plus a retry could pass the route's 60 s limit; "Try again" is the retry.
    const message = await client.beta.messages.create(
      {
        model: "claude-opus-5-5",
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        system: SYSTEM,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: Buffer.from(jpeg).toString("base64") } },
              { type: "text", text: "Type up this photo." },
            ],
          },
        ],
      },
      { timeout: 50_000, maxRetries: 0 },
    );
    if (message.stop_reason === "refusal") return { status: "failed" };
    const text = message.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("")
      .trim();
    if (!text) return { status: "failed" };
    if (text === "[[EMPTY]]") return { status: "empty" };
    return { status: "done", text };
  } catch (e) {
    console.error("Photo reading failed:", e instanceof Anthropic.APIError ? `API error: ${e.message}` : e instanceof Error ? e.message : e);
    return { status: "failed" };
  }
}
