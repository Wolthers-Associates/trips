import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, viewer: "staff" as "staff" | "client" | "public" }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/viewer", () => ({
  getViewer: async () =>
    h.viewer === "staff"
      ? { kind: "staff", profileId: "u1", name: "D", email: "d@w.com" }
      : h.viewer === "client"
        ? { kind: "client", userId: "u", email: "c@x.com" }
        : { kind: "public" },
}));

import { GET } from "./route";

const call = (trip = "ABC123", id = "s1") =>
  GET(new NextRequest(`https://trips.wolthers.com/api/suppliers/${id}/stats?trip=${trip}`), { params: Promise.resolve({ id }) });

describe("GET /api/suppliers/[id]/stats", () => {
  let fake: ReturnType<typeof fakeAdmin>;
  beforeEach(() => {
    h.viewer = "staff";
    fake = fakeAdmin(
      {
        trips: [{ id: "t1", access_code: "ABC123" }],
        trip_clients: [
          { trip_id: "t1", company_id: "k1" },
          { trip_id: "t1", company_id: "k2" },
          { trip_id: "t2", company_id: "k9" },
        ],
        companies: [{ id: "s1", name: "Fazenda", fantasy_name: null, city: null, state: null }],
      },
      { trip_supplier_stats: [{ bags_year_all: 1, contracts_year_all: 1, bags_year_clients: 1, contracts_year_clients: 1, bags_3y_clients: 1, last_visit: null }] },
    );
    h.admin = fake.client;
  });

  it.each(["client", "public"] as const)("answers 403 to a %s viewer before any lookup", async (v) => {
    h.viewer = v;
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Staff only" });
    expect(fake.calls).toEqual([]);
    expect(fake.rpcCalls).toEqual([]);
  });

  it("404s an unknown trip key", async () => {
    const res = await call("NOPE99");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  it("404s a missing company", async () => {
    expect((await call("ABC123", "gone")).status).toBe(404);
  });

  it("returns stats, passing the trip's own client ids to the rpc", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect((await res.json()).stats).toMatchObject({ name: "Fazenda", bagsYearAll: 1 });
    expect(fake.rpcCalls).toEqual([{ fn: "trip_supplier_stats", args: { p_company_id: "s1", p_client_ids: ["k1", "k2"] } }]);
  });

  it("fails when the trip's clients cannot be read, instead of answering with zeros", async () => {
    h.admin = fakeAdmin(
      { trips: [{ id: "t1", access_code: "ABC123" }], trip_clients: [], companies: [{ id: "s1", name: "F", fantasy_name: null, city: null, state: null }] },
      {},
      { "trip_clients:select": "db down" },
    ).client;
    await expect(call()).rejects.toThrow(/db down/);
  });
});
