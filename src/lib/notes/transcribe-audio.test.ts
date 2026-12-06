import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ create: vi.fn(), ctor: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    interactions = { create: h.create };
    constructor(opts: unknown) {
      h.ctor(opts);
    }
  },
}));

import { transcribeAudio } from "./transcribe-audio";

const INSTRUCTIONS =
  'Type up this recording of a meeting with a coffee supplier, word for word, in the language spoken (often Portuguese, English or Spanish). Do not translate, summarise or correct anything. Start a new line each time the speaker changes, beginning with "Speaker 1:", "Speaker 2:" and so on. Write [inaudible] for anything you cannot make out. Reply with the transcript only, with no preamble. If nobody speaks in the recording, reply with exactly: [[EMPTY]]';
const AUDIO = new Uint8Array([1, 2, 3, 4]);

describe("transcribeAudio", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.GEMINI_API_KEY = "k";
    h.create.mockReset();
    h.ctor.mockReset();
  });

  it("sends the audio inline to gemini-4-hydrogen with the spec's instructions", async () => {
    h.create.mockResolvedValue({ output_text: "Speaker 1: oi" });
    await transcribeAudio(AUDIO, "audio/mp4");
    expect(h.ctor).toHaveBeenCalledWith({ apiKey: "k" });
    const arg = h.create.mock.calls[0][0];
    expect(arg.model).toBe("gemini-4-hydrogen");
    expect(arg.input).toContainEqual({ type: "text", text: INSTRUCTIONS });
    expect(arg.input).toContainEqual({ type: "audio", data: Buffer.from(AUDIO).toString("base64"), mime_type: "audio/m4a" });
  });

  it("asks Google not to keep the meeting, and gives up after 240 seconds, with no retry", async () => {
    h.create.mockResolvedValue({ output_text: "Speaker 1: oi" });
    await transcribeAudio(AUDIO, "audio/mp4");
    expect(h.create.mock.calls[0][0].store).toBe(false);
    // Under the route's 300 seconds, so a hung call ends as failed and is saved as such.
    expect(h.create.mock.calls[0][1]).toEqual({ timeout_ms: 240_000, retries: { strategy: "none" } });
  });

  it("returns done with the trimmed text", async () => {
    h.create.mockResolvedValue({ output_text: "  Speaker 1: oi \n" });
    expect(await transcribeAudio(AUDIO, "audio/webm;codecs=opus")).toEqual({ status: "done", text: "Speaker 1: oi" });
  });

  it("returns empty for [[EMPTY]]", async () => {
    h.create.mockResolvedValue({ output_text: "[[EMPTY]]\n" });
    expect(await transcribeAudio(AUDIO, "audio/ogg")).toEqual({ status: "empty" });
  });

  it("returns failed when the reply has no text, and says so in the log", async () => {
    h.create.mockResolvedValue({});
    expect(await transcribeAudio(AUDIO, "audio/ogg")).toEqual({ status: "failed" });
    expect(console.error).toHaveBeenCalledWith("Recording transcript: Gemini replied with no text");
  });

  it("returns failed without GEMINI_API_KEY", async () => {
    delete process.env.GEMINI_API_KEY;
    expect(await transcribeAudio(AUDIO, "audio/mp4")).toEqual({ status: "failed" });
    expect(h.create).not.toHaveBeenCalled();
  });

  it("returns failed when Gemini throws", async () => {
    h.create.mockRejectedValue(new Error("boom"));
    expect(await transcribeAudio(AUDIO, "audio/mp4")).toEqual({ status: "failed" });
  });

  it("returns failed for a type Gemini can't take", async () => {
    expect(await transcribeAudio(AUDIO, "video/mp4")).toEqual({ status: "failed" });
    expect(h.create).not.toHaveBeenCalled();
  });
});
