import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { sameCompanyOffices } from "./offices";

const rpcRow = (id: string, name: string, city: string) => ({ id, name, fantasy_name: null, city, state: "MG", country: "Brazil", address: null, latitude: null, longitude: null });

describe("sameCompanyOffices", () => {
  it("lists the visited office first, then the other offices, leaving out lookalikes", async () => {
    const fake = fakeAdmin(
      { companies: [{ id: "g", name: "Cooxupé", fantasy_name: null, city: "Guaxupé", state: "MG", address: "A", latitude: 1, longitude: 2 }] },
      { trip_search_companies: [rpcRow("s", "Cooxupé Santos", "Santos"), rpcRow("g", "Cooxupé", "Guaxupé"), rpcRow("a", "Cooxupé-Alfenas", "Alfenas"), rpcRow("x", "Cooxupéx", "Y")] },
    );
    h.admin = fake.client;
    const offices = await sameCompanyOffices("g");
    expect(offices.map((o) => o.id)).toEqual(["g", "s", "a"]);
    expect(offices[0]).toMatchObject({ name: "Cooxupé", city: "Guaxupé", lat: 1, lng: 2 });
  });

  it("returns only a generic-named company itself, without searching", async () => {
    const fake = fakeAdmin({ companies: [{ id: "f", name: "Fazenda Boa Vista", fantasy_name: null }] });
    h.admin = fake.client;
    expect((await sameCompanyOffices("f")).map((o) => o.id)).toEqual(["f"]);
    expect(fake.rpcCalls).toEqual([]);
  });

  it("is empty when the company is not found", async () => {
    h.admin = fakeAdmin({ companies: [] }).client;
    expect(await sameCompanyOffices("nope")).toEqual([]);
  });

  it("throws on a database error", async () => {
    h.admin = fakeAdmin({ companies: [] }, {}, { "companies:select": "boom" }).client;
    await expect(sameCompanyOffices("g")).rejects.toThrow("boom");
  });
});
