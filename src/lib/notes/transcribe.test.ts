import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => ({ create: vi.fn(), ctor: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  class Anthropic {
    static APIError = APIError;
    beta = { messages: { create: h.create } };
    constructor(opts: unknown) {
      h.ctor(opts);
    }
  }
  return { default: Anthropic };
});

import Anthropic from "@anthropic-ai/sdk";
import { transcribePhoto } from "./transcribe";

const SYSTEM =
  "You type up photos taken during meetings with coffee suppliers: whiteboards, handwritten pages, printed sheets and hand-drawn charts. Write out every word, number and label you can see, in the language it is written in, keeping its line breaks and the order a reader would follow. For a chart, give its title, the axis labels and every number or label shown. Do not summarise, translate, correct or add anything. Write [unreadable] for anything you cannot read. Reply with the text only, with no preamble. If the photo has no text at all, reply with exactly: [[EMPTY]]";
const reply = (text: string, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "text", text }] });
const bytes = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);

describe("transcribePhoto", () => {
  beforeEach(() => {
    h.create.mockReset();
    h.ctor.mockReset();
    vi.restoreAllMocks();
    process.env.ANTHROPIC_API_KEY = "k";
  });

  it("sends the photo with the exact request and options", async () => {
    h.create.mockResolvedValue(reply("x"));
    await transcribePhoto(bytes);
    expect(h.create).toHaveBeenCalledTimes(1);
    const [params, options] = h.create.mock.calls[0];
    expect(params).toEqual({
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
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: Buffer.from(bytes).toString("base64") } },
            { type: "text", text: "Type up this photo." },
          ],
        },
      ],
    });
    expect(params).not.toHaveProperty("thinking");
    expect(options).toEqual({ timeout: 50_000, maxRetries: 0 });
  });

  it("returns the text, joining only text blocks", async () => {
    h.create.mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "hmm" }, { type: "fallback" }, { type: "text", text: "Preço 2027\n" }, { type: "text", text: "Arábica 52" }],
    });
    expect(await transcribePhoto(bytes)).toEqual({ status: "done", text: "Preço 2027\nArábica 52" });
  });

  it("returns empty for [[EMPTY]]", async () => {
    h.create.mockResolvedValue(reply(" [[EMPTY]]\n"));
    expect(await transcribePhoto(bytes)).toEqual({ status: "empty" });
  });

  it("fails on a refusal", async () => {
    h.create.mockResolvedValue(reply("no", "refusal"));
    expect(await transcribePhoto(bytes)).toEqual({ status: "failed" });
  });

  it("fails when the reply has no text", async () => {
    h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "x" }] });
    expect(await transcribePhoto(bytes)).toEqual({ status: "failed" });
  });

  it("fails on an API error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.create.mockRejectedValue(new (Anthropic as unknown as { APIError: new (m: string) => Error }).APIError("overloaded"));
    expect(await transcribePhoto(bytes)).toEqual({ status: "failed" });
  });

  it("fails on any other thrown error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.create.mockRejectedValue(new Error("network"));
    expect(await transcribePhoto(bytes)).toEqual({ status: "failed" });
  });

  it("fails without a key, logging once and calling nothing", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await transcribePhoto(bytes)).toEqual({ status: "failed" });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("Photo reading: ANTHROPIC_API_KEY is not set");
    expect(h.ctor).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });
});
