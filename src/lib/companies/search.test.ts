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
      address: null, lat: null, lng: null, individual: false,
    });
  });

  it("builds the address from sys's street fields", async () => {
    const fake = fakeAdmin(
      { companies: [{ id: "c1", person_type: "J", street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy" }] },
      { trip_search_companies: [{ id: "c1", name: "Café Japy", fantasy_name: null, city: "Guaxupé", state: "MG", country: "Brazil", address: null, latitude: null, longitude: null }] },
    );
    h.admin = fake.client;
    const hits = await searchCompanies("Japy", "host");
    expect(hits[0].address).toBe("Rod. BR 146, 100, Japy");
  });

  it("marks individuals (person_type F) with one extra read", async () => {
    const row = (id: string, name: string) => ({ id, name, fantasy_name: null, city: "Patrocínio", state: "MG", country: "Brazil", address: null, latitude: null, longitude: null });
    const fake = fakeAdmin(
      { companies: [{ id: "p", person_type: "F" }, { id: "j", person_type: "J" }, { id: "n", person_type: null }] },
      { trip_search_companies: [row("p", "José Batista Ferreira"), row("j", "José Café Ltda"), row("n", "José Comércio"), row("x", "José X")] },
    );
    h.admin = fake.client;
    const hits = await searchCompanies("jose", "host");
    expect(hits.map((x) => [x.id, x.individual])).toEqual([["p", true], ["j", false], ["n", false], ["x", false]]);
    const reads = fake.calls.filter((c) => c.table === "companies");
    expect(reads).toEqual([{ table: "companies", op: "select", payload: undefined, filters: ["id in"] }]);
  });

  it("skips the individuals read when nothing is found", async () => {
    const fake = fakeAdmin({ companies: [] }, { trip_search_companies: [] });
    h.admin = fake.client;
    expect(await searchCompanies("zzz", "host")).toEqual([]);
    expect(fake.calls).toEqual([]);
  });

  it("throws when the individuals read fails", async () => {
    h.admin = fakeAdmin({ companies: [] }, { trip_search_companies: [{ id: "c1", name: "Poços Coffee" }] }, { "companies:select": "boom" }).client;
    await expect(searchCompanies("Po", "host")).rejects.toThrow("Company search failed: boom");
  });

  it("does not query for fewer than two characters", async () => {
    const fake = fakeAdmin({});
    h.admin = fake.client;
    expect(await searchCompanies("P", "host")).toEqual([]);
    expect(fake.rpcCalls).toEqual([]);
  });
});
