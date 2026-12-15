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

import { LIVE_INSTRUCTIONS, LIVE_MODEL, transcribeLive } from "./live-transcribe";

const AUDIO = new Uint8Array([1, 2, 3]);
const CONTEXT = { sections: ["Crop and volumes", "Quality"], before: ["A colheita atrasou."], suggested: ["Harvest late in the south."] };
const REPLY = {
  lines: [{ lang: "pt", text: "Choveu pouco em outubro.", english: "It rained little in October." }],
  points: [{ section: "Crop and volumes", text: "Little rain in October." }],
};

describe("transcribeLive", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.GEMINI_API_KEY = "k";
    h.create.mockReset();
    h.ctor.mockReset();
  });

  it("asks the fast model for JSON, with low thinking, not kept by Google, 25 seconds at most and no retry", async () => {
    h.create.mockResolvedValue({ output_text: JSON.stringify(REPLY) });
    await transcribeLive(AUDIO, "audio/mp4", CONTEXT);
    expect(h.ctor).toHaveBeenCalledWith({ apiKey: "k" });
    const [arg, opts] = h.create.mock.calls[0];
    expect(arg.model).toBe(LIVE_MODEL);
    expect(LIVE_MODEL).toBe("gemini-flash-latest");
    expect(arg.store).toBe(false);
    // Not "minimal": the newest fast models refuse it, and with it every slice.
    expect(arg.generation_config).toEqual({ thinking_level: "low" });
    expect(arg.response_format.mime_type).toBe("application/json");
    expect(arg.response_format.schema.required).toEqual(["lines", "points"]);
    expect(opts).toEqual({ timeout_ms: 25_000, retries: { strategy: "none" } });
  });

  it("sends the instructions, the sections, what came before and what was suggested, then the audio", async () => {
    h.create.mockResolvedValue({ output_text: JSON.stringify(REPLY) });
    await transcribeLive(AUDIO, "audio/webm;codecs=opus", CONTEXT);
    const input = h.create.mock.calls[0][0].input;
    expect(input[0]).toEqual({ type: "text", text: LIVE_INSTRUCTIONS });
    expect(input[1].text).toContain('Section titles in the note: "Crop and volumes", "Quality".');
    expect(input[1].text).toContain("Heard just before this slice:\nA colheita atrasou.");
    expect(input[1].text).toContain("Points already suggested:\n- Harvest late in the south.");
    expect(input[2]).toEqual({ type: "audio", data: Buffer.from(AUDIO).toString("base64"), mime_type: "audio/webm" });
  });

  it("takes any language, and several in one conversation", () => {
    expect(LIVE_INSTRUCTIONS).toContain("Any language may be spoken, and several in the same conversation");
    expect(LIVE_INSTRUCTIONS).toContain("in the language it was said in");
  });

  it("says so when the note has no sections and nothing came before", async () => {
    h.create.mockResolvedValue({ output_text: JSON.stringify(REPLY) });
    await transcribeLive(AUDIO, "audio/mp4", { sections: [], before: [], suggested: [] });
    const text = h.create.mock.calls[0][0].input[1].text;
    expect(text).toContain("The note has no sections yet.");
    expect(text).toContain("This is the first slice.");
    expect(text).not.toContain("already suggested");
  });

  it("returns the checked reply", async () => {
    h.create.mockResolvedValue({ output_text: JSON.stringify({ ...REPLY, extra: 1 }) });
    expect(await transcribeLive(AUDIO, "audio/mp4", CONTEXT)).toEqual({ status: "done", reply: REPLY });
  });

  it("is failed, and logs, when the reply isn't JSON or hasn't the shape", async () => {
    h.create.mockResolvedValue({ output_text: "Sure! Here it is" });
    expect(await transcribeLive(AUDIO, "audio/mp4", CONTEXT)).toEqual({ status: "failed" });
    expect(console.error).toHaveBeenCalledWith("Live transcript: Gemini's reply isn't JSON");
    h.create.mockResolvedValue({ output_text: JSON.stringify({ lines: [] }) });
    expect(await transcribeLive(AUDIO, "audio/mp4", CONTEXT)).toEqual({ status: "failed" });
  });

  it("is failed when Gemini throws, with no key, or for audio it can't read, and never calls it then", async () => {
    h.create.mockRejectedValue(new Error("deadline"));
    expect(await transcribeLive(AUDIO, "audio/mp4", CONTEXT)).toEqual({ status: "failed" });
    h.create.mockReset();
    delete process.env.GEMINI_API_KEY;
    expect(await transcribeLive(AUDIO, "audio/mp4", CONTEXT)).toEqual({ status: "failed" });
    process.env.GEMINI_API_KEY = "k";
    expect(await transcribeLive(AUDIO, "video/mp4", CONTEXT)).toEqual({ status: "failed" });
    expect(h.create).not.toHaveBeenCalled();
  });
});
