import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, staff: true }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/viewer", () => ({
  getViewer: async () => (h.staff ? { kind: "staff", profileId: "u1", name: "D", email: "d@w.com" } : { kind: "client", userId: "u", email: "c@x.com" }),
}));

import { GET } from "./route";

const req = (qs: string) => new NextRequest(`https://trips.wolthers.com/api/companies/search?${qs}`);
let rpcCalls: { fn: string; args: unknown }[];

describe("GET /api/companies/search", () => {
  beforeEach(() => {
    h.staff = true;
    const fake = fakeAdmin({}, {
      trip_search_companies: [
        { id: "a", name: "Cooxupé Santos", fantasy_name: null, city: "Santos" },
        { id: "c", name: "Cooperativa Regional", fantasy_name: "Cooxupé", city: "Guaxupé" },
      ],
    });
    h.admin = fake.client;
    rpcCalls = fake.rpcCalls;
  });

  it("is staff only", async () => {
    h.staff = false;
    expect((await GET(req("q=coo"))).status).toBe(403);
  });

  it("with grouped=1 searches 50 and returns one group for two offices of a company", async () => {
    const body = await (await GET(req("q=coo&grouped=1"))).json();
    expect(rpcCalls[0]).toEqual({ fn: "trip_search_companies", args: { p_query: "coo", p_role: "any", p_limit: 50 } });
    expect(body.companies).toHaveLength(2);
    expect(body.groups).toHaveLength(1);
    expect(body.groups[0].label).toBe("Cooxupé");
    expect(body.groups[0].offices.map((o: { id: string }) => o.id)).toEqual(["c", "a"]);
  });

  it("without grouped keeps the default limit", async () => {
    await GET(req("q=coo&role=host"));
    expect(rpcCalls[0].args).toEqual({ p_query: "coo", p_role: "host", p_limit: 20 });
  });
});
