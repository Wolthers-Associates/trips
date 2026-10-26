import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  user: null as null | { id: string },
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

  it("is public for an external profile", async () => {
    h.user = { id: "u2" };
    h.profile = { full_name: "Roger", email: "roger@johjoh.com", user_type: "external" };
    expect(await getViewer()).toEqual({ kind: "public" });
  });

  it.each([
    [{ status: "pending", is_active: true }],
    [{ status: "active", is_active: false }],
    [{ status: null, is_active: true }],
  ])("is public for an internal profile that is not active and approved (%j)", async (state) => {
    h.user = { id: "u3" };
    h.profile = { full_name: "New Hire", email: "new@wolthers.com", user_type: "internal", ...state };
    expect(await getViewer()).toEqual({ kind: "public" });
  });

  it("requireStaff rejects a public viewer", async () => {
    await expect(requireStaff()).rejects.toThrow("STAFF_ONLY");
  });
});
