import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { searchCompanies } from "./search";

describe("searchCompanies", () => {
  it("searches hosts through the accent-insensitive RPC", async () => {
    const fake = fakeAdmin({}, {
      trip_search_companies: [
        { id: "c1", name: "Poços Coffee", fantasy_name: null, city: "Poços de Caldas", state: "MG", country: "Brazil", address: null, latitude: null, longitude: null },
      ],
    });
    h.admin = fake.client;
    const hits = await searchCompanies("Po", "host");
    expect(fake.rpcCalls).toEqual([{ fn: "trip_search_companies", args: { p_query: "Po", p_role: "host", p_limit: 20 } }]);
    expect(hits[0]).toEqual({
      id: "c1", name: "Poços Coffee", fantasyName: null, city: "Poços de Caldas", state: "MG", country: "Brazil",
      address: null, lat: null, lng: null,
    });
  });

  it("does not query for fewer than two characters", async () => {
    const fake = fakeAdmin({});
    h.admin = fake.client;
    expect(await searchCompanies("P", "host")).toEqual([]);
    expect(fake.rpcCalls).toEqual([]);
  });
});
