import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email?: string; email_confirmed_at?: string | null },
  profile: null as null | { full_name: string | null; email: string | null; user_type: string | null; status?: string | null; is_active?: boolean | null },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: h.user }, error: null }) },
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: h.profile, error: null }) }),
      }),
    }),
  }),
}));

import { getViewer, requireStaff } from "./viewer";

const CONFIRMED = "2026-11-01T10:00:00Z";

describe("getViewer", () => {
  beforeEach(() => {
    h.user = null;
    h.profile = null;
  });

  it("is public without a session", async () => {
    expect(await getViewer()).toEqual({ kind: "public" });
  });

  it("is staff for an internal profile", async () => {
    h.user = { id: "u1" };
    h.profile = { full_name: "Daniel Wolthers", email: "daniel@wolthers.com", user_type: "internal", status: "active", is_active: true };
    expect(await getViewer()).toEqual({
      kind: "staff",
      profileId: "u1",
      name: "Daniel Wolthers",
      email: "daniel@wolthers.com",
    });
  });

  it("a signed-in non-staff person is a client, with their email lower-cased", async () => {
    h.user = { id: "u2", email: " Thomas@JohJoh.com ", email_confirmed_at: CONFIRMED };
    h.profile = { full_name: "Thomas", email: "thomas@johjoh.com", user_type: "external" };
    expect(await getViewer()).toEqual({ kind: "client", userId: "u2", email: "thomas@johjoh.com" });
  });

  it("a signed-in person with no profile is a client", async () => {
    h.user = { id: "u4", email: "Kate@Example.com", email_confirmed_at: CONFIRMED };
    h.profile = null;
    expect(await getViewer()).toEqual({ kind: "client", userId: "u4", email: "kate@example.com" });
  });

  it.each([
    [{ status: "pending", is_active: true }],
    [{ status: "active", is_active: false }],
    [{ status: null, is_active: true }],
  ])("is a client for an internal profile that is not active and approved (%j)", async (state) => {
    h.user = { id: "u3", email: "New@Wolthers.com", email_confirmed_at: CONFIRMED };
    h.profile = { full_name: "New Hire", email: "new@wolthers.com", user_type: "internal", ...state };
    expect(await getViewer()).toEqual({ kind: "client", userId: "u3", email: "new@wolthers.com" });
  });

  it.each([[null], [undefined]])("a signed-in person with an unconfirmed email is public (email_confirmed_at %s)", async (confirmed) => {
    h.user = { id: "u5", email: "thomas@johjoh.com", email_confirmed_at: confirmed };
    h.profile = null;
    expect(await getViewer()).toEqual({ kind: "public" });
  });

  it("an unconfirmed email does not change staff", async () => {
    h.user = { id: "u1", email: "daniel@wolthers.com", email_confirmed_at: null };
    h.profile = { full_name: "Daniel Wolthers", email: "daniel@wolthers.com", user_type: "internal", status: "active", is_active: true };
    expect((await getViewer()).kind).toBe("staff");
  });

  it("requireStaff rejects a public viewer", async () => {
    await expect(requireStaff()).rejects.toThrow("STAFF_ONLY");
  });
});
