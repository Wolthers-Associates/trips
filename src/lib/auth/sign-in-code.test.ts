import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";
import type { TravellerRow } from "./client-access";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/email/sign-in-code", () => ({ sendSignInCodeEmail: vi.fn() }));

import { createAdminClient } from "@/lib/supabase/admin";
import { loginMayHaveCode, sendSignInCodeIfOnATrip, type CodeDeps } from "./sign-in-code";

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
      return { code: "123456", userId: "u1" };
    }),
    loginMayHaveCode: vi.fn(async () => {
      calls.push("loginMayHaveCode");
      return true;
    }),
    send: vi.fn(async () => void calls.push("send")),
  };
  return { d, calls };
}

/** The admin client as the login check sees it: one auth user (or a lookup error), plus any table rows (which it must not read). */
function adminWith(opts: { user?: { id: string; email_confirmed_at: string | null }; userError?: string; profiles?: { id: string }[] }) {
  const fake = fakeAdmin({ profiles: opts.profiles ?? [] });
  const getUserById = vi.fn(async () =>
    opts.userError ? { data: { user: null }, error: { message: opts.userError } } : { data: { user: opts.user ?? null }, error: null },
  );
  const client = { ...fake.client, auth: { admin: { getUserById } } };
  vi.mocked(createAdminClient).mockReturnValue(client as unknown as ReturnType<typeof createAdminClient>);
  return { getUserById, calls: fake.calls };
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

  it("creates the login before minting the code, and checks the login before sending", async () => {
    const { d, calls } = deps([row("roger@johjoh.com")]);
    await sendSignInCodeIfOnATrip("roger@johjoh.com", d);
    expect(calls).toEqual(["ensureUser", "mintCode", "loginMayHaveCode", "send"]);
    expect(d.loginMayHaveCode).toHaveBeenCalledWith("u1");
  });
});

// sys's refuseUnconfirmedLogin, mirrored: someone could sign up a traveller's address with their own
// password and leave it unconfirmed; a trips code would confirm it and hand them the account.
describe("sendSignInCodeIfOnATrip, the login check", () => {
  afterEach(() => vi.restoreAllMocks());

  function withRealCheck(rows: TravellerRow[]) {
    const { d } = deps(rows);
    d.loginMayHaveCode = loginMayHaveCode;
    return d;
  }

  it("an existing unconfirmed login gets no code", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    adminWith({ user: { id: "u1", email_confirmed_at: null } });
    const d = withRealCheck([row("thomas@johjoh.com")]);
    expect(await sendSignInCodeIfOnATrip("thomas@johjoh.com", d)).toBe(false);
    expect(d.send).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    const logged = warn.mock.calls.flat().join(" ");
    expect(logged).toContain("u1");
    expect(logged).not.toContain("thomas@johjoh.com");
  });

  // The shared DB's handle_new_user trigger can give an attacker's own sign-up a QC profile, so it proves nothing (R11b).
  it("an unconfirmed login gets no code even with a QC profile", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { calls } = adminWith({ user: { id: "u1", email_confirmed_at: null }, profiles: [{ id: "u1" }] });
    const d = withRealCheck([row("thomas@johjoh.com")]);
    expect(await sendSignInCodeIfOnATrip("thomas@johjoh.com", d)).toBe(false);
    expect(d.send).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it("a confirmed login gets a code", async () => {
    const { getUserById } = adminWith({ user: { id: "u1", email_confirmed_at: "2026-11-01T10:00:00Z" } });
    const d = withRealCheck([row("thomas@johjoh.com")]);
    expect(await sendSignInCodeIfOnATrip("thomas@johjoh.com", d)).toBe(true);
    expect(d.send).toHaveBeenCalledWith("thomas@johjoh.com", "123456");
    expect(getUserById).toHaveBeenCalledWith("u1");
  });

  it("a failed check sends nothing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const admin of [{ userError: "auth down" }, {}]) {
      adminWith(admin);
      const d = withRealCheck([row("thomas@johjoh.com")]);
      expect(await sendSignInCodeIfOnATrip("thomas@johjoh.com", d)).toBe(false);
      expect(d.send).not.toHaveBeenCalled();
    }
  });

  it("a check that throws sends nothing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(createAdminClient).mockImplementation(() => {
      throw new Error("no service key");
    });
    const d = withRealCheck([row("thomas@johjoh.com")]);
    expect(await sendSignInCodeIfOnATrip("thomas@johjoh.com", d)).toBe(false);
    expect(d.send).not.toHaveBeenCalled();
  });
});
