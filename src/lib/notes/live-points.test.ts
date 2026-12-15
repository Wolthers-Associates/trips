import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  class Anthropic {
    static APIError = APIError;
    beta = { messages: { create: h.create } };
  }
  return { default: Anthropic };
});
import { livePoints, pointsMessage, POINTS_SYSTEM, type PointsContext } from "./live-points";

const CONTEXT: PointsContext = {
  sections: ["Crop and volumes", "Quality"],
  before: [{ speaker: "2", lang: "en", text: "How was the rain?", translation: null }],
  lines: [{ speaker: "1", lang: "pt", text: "Choveu pouco.", translation: "It rained little." }],
  suggested: ["Harvest late in the south."],
};
const reply = (v: unknown, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "thinking", thinking: "" }, { type: "text", text: typeof v === "string" ? v : JSON.stringify(v) }] });

beforeEach(() => {
  h.create.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.env.ANTHROPIC_API_KEY = "k";
});

describe("livePoints", () => {
  it("asks Claude for JSON, quickly and once", async () => {
    h.create.mockResolvedValue(reply({ points: [{ section: "Quality", text: "Clean cups." }] }));
    expect(await livePoints(CONTEXT)).toEqual({ status: "done", points: [{ section: "Quality", text: "Clean cups." }] });
    const [params, options] = h.create.mock.calls[0];
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.output_config.effort).toBe("low");
    expect(params.output_config.format.type).toBe("json_schema");
    expect(params.system).toBe(POINTS_SYSTEM);
    expect(params.messages).toEqual([{ role: "user", content: pointsMessage(CONTEXT) }]);
    expect(options).toEqual({ timeout: 45_000, maxRetries: 0 });
  });

  it("gives the sections, what was suggested, what came before, and the new lines last", () => {
    expect(pointsMessage(CONTEXT)).toBe(
      [
        'Section titles in the note: "Crop and volumes", "Quality".',
        "Points already suggested:\n- Harvest late in the south.",
        "Earlier lines:\nSpeaker 2 (en): How was the rain?",
        "New lines:\nSpeaker 1 (pt): Choveu pouco. [Translation: It rained little.]",
      ].join("\n\n"),
    );
    expect(pointsMessage({ sections: [], before: [], suggested: [], lines: CONTEXT.lines })).toMatch(/^The note has no sections yet\.\n\nNew lines:/);
  });

  it("is failed for a refusal, a cut-off answer, one that isn't points, an error and no key", async () => {
    for (const answer of [reply({ points: [] }, "refusal"), reply({ points: [] }, "max_tokens"), reply("no"), reply({ other: 1 })]) {
      h.create.mockResolvedValueOnce(answer);
      expect(await livePoints(CONTEXT)).toEqual({ status: "failed" });
    }
    h.create.mockRejectedValueOnce(new Error("down"));
    expect(await livePoints(CONTEXT)).toEqual({ status: "failed" });
    delete process.env.ANTHROPIC_API_KEY;
    expect(await livePoints(CONTEXT)).toEqual({ status: "failed" });
  });
});
