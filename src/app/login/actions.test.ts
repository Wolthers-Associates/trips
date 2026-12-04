import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/trips/keys", () => ({ resolveTripKey: vi.fn() }));
vi.mock("@/lib/auth/sign-in-code", () => ({ sendSignInCodeIfOnATrip: vi.fn() }));

import { resolveTripKey } from "@/lib/trips/keys";
import { sendSignInCodeIfOnATrip } from "@/lib/auth/sign-in-code";
import { openTrip, requestSignInCode } from "./actions";
import { MIN_ANSWER_MS } from "./timing";

const resolve = vi.mocked(resolveTripKey);
const send = vi.mocked(sendSignInCodeIfOnATrip);

describe("openTrip", () => {
  it("opens a trip by a code typed in lower case with spaces", async () => {
    resolve.mockResolvedValue({ tripId: "t1", canonicalKey: "RIC-DEC26", isAlias: false });
    expect(await openTrip("  ric-dec26 ")).toEqual({ key: "RIC-DEC26" });
    expect(resolve).toHaveBeenCalledWith("ric-dec26");
  });

  it("opens a trip by an old key, under its current key", async () => {
    resolve.mockResolvedValue({ tripId: "t1", canonicalKey: "RIC-DEC26", isAlias: true });
    expect(await openTrip("OLD-KEY")).toEqual({ key: "RIC-DEC26" });
  });

  it("returns null for an unknown code", async () => {
    resolve.mockResolvedValue(null);
    expect(await openTrip("nope")).toBeNull();
  });
});

describe("requestSignInCode", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  for (const sent of [true, false]) {
    it(`takes at least ${MIN_ANSWER_MS}ms when a code was ${sent ? "" : "not "}sent`, async () => {
      send.mockResolvedValue(sent);
      let done = false;
      const p = requestSignInCode("a@b.com").then(() => { done = true; });
      await vi.advanceTimersByTimeAsync(MIN_ANSWER_MS - 1);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await p;
      expect(done).toBe(true);
    });
  }

  it("swallows a sending error", async () => {
    send.mockRejectedValue(new Error("smtp down"));
    const p = requestSignInCode("a@b.com");
    await vi.advanceTimersByTimeAsync(MIN_ANSWER_MS);
    await expect(p).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });
});
