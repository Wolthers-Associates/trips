import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jobs: Array<() => Promise<void>> = [];
vi.mock("next/server", () => ({ after: (fn: () => Promise<void>) => { jobs.push(fn); } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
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
    jobs.length = 0;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function answerTime(email: string) {
    let done = false;
    const p = requestSignInCode(email).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(MIN_ANSWER_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(done).toBe(true);
  }

  for (const sent of [true, false]) {
    it(`takes ${MIN_ANSWER_MS}ms when a code was ${sent ? "" : "not "}sent`, async () => {
      send.mockResolvedValue(sent);
      await answerTime(`timing-${sent}@x.com`);
      await jobs[0]();
    });
  }

  it("answers after MIN_ANSWER_MS even when sending never finishes", async () => {
    send.mockReturnValue(new Promise(() => {}));
    await answerTime("never@x.com");
  });

  it("The background job sends to the email", async () => {
    send.mockResolvedValue(true);
    await answerTime("job@x.com");
    await jobs[0]();
    expect(send).toHaveBeenCalledWith("job@x.com");
  });

  it("A sending error in the background is logged, not thrown", async () => {
    send.mockRejectedValue(new Error("smtp down"));
    await answerTime("err@x.com");
    await expect(jobs[0]()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });

  it.each([
    ["no @", "roger"],
    ["too long", `${"a".repeat(245)}@johjoh.com`],
    ["not a string", 42],
    ["null", null],
  ])("a non-email (%s) schedules nothing and still answers at 600ms", async (_, input) => {
    send.mockClear();
    await answerTime(input as unknown as string);
    expect(jobs).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("a second request for the same email within 30s sends nothing", async () => {
    send.mockClear();
    send.mockResolvedValue(true);
    await answerTime("twice@x.com");
    await answerTime("Twice@x.com ");
    for (const j of jobs) await j();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
