// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { liveKey } from "./live-key";

let fetchMock: ReturnType<typeof vi.fn>;
let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  process.env.SONIOX_API_KEY = "real-key";
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ api_key: "snx_temp_1", expires_at: "x" }), { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  errors.mockClear();
});
afterEach(() => {
  delete process.env.SONIOX_API_KEY;
  vi.unstubAllGlobals();
});

describe("liveKey", () => {
  it("asks Soniox for a key that opens one stream within a minute", async () => {
    expect(await liveKey()).toEqual({ status: "ok", key: "snx_temp_1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.soniox.com/v1/auth/temporary-api-key");
    expect(init.headers.Authorization).toBe("Bearer real-key");
    expect(JSON.parse(init.body)).toEqual({ usage_type: "transcribe_websocket", expires_in_seconds: 60, single_use: true, max_session_duration_seconds: 18_000 });
  });

  it("says when there is no key of ours, and asks nobody", async () => {
    delete process.env.SONIOX_API_KEY;
    expect(await liveKey()).toEqual({ status: "unset" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(errors.mock.calls[0].join(" ")).toContain("SONIOX_API_KEY is not set");
  });

  it.each([
    [401, "unset"],
    [402, "credit"],
    [429, "failed"],
    [500, "failed"],
  ])("a %i from Soniox is %s, and the log has its answer but never our key", async (status, as) => {
    fetchMock.mockResolvedValue(new Response("the reason", { status }));
    expect(await liveKey()).toEqual({ status: as });
    const log = errors.mock.calls.flat().join(" ");
    expect(log).toContain("the reason");
    expect(log).not.toContain("real-key");
  });

  it("never throws: no answer, or one without a key, is failed", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(await liveKey()).toEqual({ status: "failed" });
    fetchMock.mockResolvedValue(new Response("{}", { status: 201 }));
    expect(await liveKey()).toEqual({ status: "failed" });
  });
});
