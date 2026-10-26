import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, opts: { cookies: { setAll: (c: { name: string; value: string; options?: object }[]) => void } }) => ({
    auth: {
      getUser: async () => {
        h.getUser();
        // Supabase rotates the refresh token while getting the user.
        opts.cookies.setAll([{ name: "sb-x-auth-token", value: "rotated", options: { path: "/" } }]);
        return { data: { user: { id: "u1" } }, error: null };
      },
    },
  }),
}));

import { proxy } from "./proxy";

describe("proxy", () => {
  it("refreshes the session and passes rotated cookies to the browser", async () => {
    h.getUser.mockReset();
    const request = new NextRequest("http://localhost/trips/JOH-JUL27/calendar", { headers: { cookie: "sb-x-auth-token=old" } });
    const response = await proxy(request);
    expect(h.getUser).toHaveBeenCalledOnce();
    expect(response.cookies.get("sb-x-auth-token")?.value).toBe("rotated");
  });

  it("skips the auth round-trip for visitors without a session", async () => {
    h.getUser.mockReset();
    await proxy(new NextRequest("http://localhost/trips/JOH-JUL27"));
    expect(h.getUser).not.toHaveBeenCalled();
  });
});
