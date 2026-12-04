import { describe, expect, it, vi } from "vitest";
import type { TravellerRow } from "./client-access";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/email/sign-in-code", () => ({ sendSignInCodeEmail: vi.fn() }));

import { sendSignInCodeIfOnATrip, type CodeDeps } from "./sign-in-code";

const row = (email: string): TravellerRow => ({
  trip_id: "t1",
  company_id: "c1",
  guest_name: "Roger",
  guest_email: email,
  user_profiles: null,
  contacts: null,
});

function deps(rows: TravellerRow[]) {
  const calls: string[] = [];
  const d: CodeDeps = {
    travellers: async () => rows,
    ensureUser: vi.fn(async () => void calls.push("ensureUser")),
    mintCode: vi.fn(async () => {
      calls.push("mintCode");
      return "123456";
    }),
    send: vi.fn(async () => void calls.push("send")),
  };
  return { d, calls };
}

describe("sendSignInCodeIfOnATrip", () => {
  it("sends a code to an email on a trip", async () => {
    const { d } = deps([row("roger@johjoh.com")]);
    expect(await sendSignInCodeIfOnATrip(" Roger@JohJoh.com ", d)).toBe(true);
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(d.send).toHaveBeenCalledWith("roger@johjoh.com", "123456");
  });

  it("sends nothing for an email on no trip", async () => {
    const { d } = deps([row("roger@johjoh.com")]);
    expect(await sendSignInCodeIfOnATrip("nobody@else.com", d)).toBe(false);
    expect(d.ensureUser).not.toHaveBeenCalled();
    expect(d.mintCode).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
  });

  it("sends nothing for a wolthers.com address", async () => {
    const { d } = deps([row("daniel@wolthers.com")]);
    expect(await sendSignInCodeIfOnATrip("Daniel@Wolthers.com", d)).toBe(false);
    expect(d.send).not.toHaveBeenCalled();
  });

  it("sends nothing for something that isn't an email", async () => {
    const { d } = deps([row("roger")]);
    expect(await sendSignInCodeIfOnATrip("roger", d)).toBe(false);
    expect(d.send).not.toHaveBeenCalled();
  });

  it("creates the login before minting the code", async () => {
    const { d, calls } = deps([row("roger@johjoh.com")]);
    await sendSignInCodeIfOnATrip("roger@johjoh.com", d);
    expect(calls).toEqual(["ensureUser", "mintCode", "send"]);
  });
});
