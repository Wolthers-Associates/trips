import { describe, expect, it, vi } from "vitest";

const signOut = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signOut } }) }));

import { POST } from "./route";

describe("POST /auth/signout", () => {
  it("signs out of trips on this device only, then goes to sign in", async () => {
    const res = await POST(new Request("https://trips.wolthers.com/auth/signout", { method: "POST" }));
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://trips.wolthers.com/login");
  });
});
