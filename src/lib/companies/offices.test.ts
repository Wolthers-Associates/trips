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
      {
        trip_search_companies: [
          rpcRow("s", "Cooxupé Santos", "Santos"), rpcRow("g", "Cooxupé", "Guaxupé"), rpcRow("a", "Cooxupé-Alfenas", "Alfenas"),
          rpcRow("x", "Cooxupéx", "Y"), rpcRow("c", "Carpec Cooxupé", "Carmo"),
        ],
      },
    );
    h.admin = fake.client;
    const offices = await sameCompanyOffices("g");
    expect(offices.map((o) => o.id)).toEqual(["g", "s", "a"]);
    expect(offices[0]).toMatchObject({ name: "Cooxupé", city: "Guaxupé", lat: 1, lng: 2, individual: false });
  });

  it("builds the visited office's address from sys's street fields", async () => {
    const fake = fakeAdmin(
      { companies: [{ id: "g", name: "Cooxupé", fantasy_name: null, city: "Guaxupé", state: "MG", address: null, street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy" }] },
      { trip_search_companies: [] },
    );
    h.admin = fake.client;
    const result = await sameCompanyOffices("g");
    expect(result[0].address).toBe("Rod. BR 146, 100, Japy");
  });

  it("returns only an individual itself, without searching for namesakes", async () => {
    const fake = fakeAdmin(
      { companies: [{ id: "p1", name: "José Batista Ferreira", fantasy_name: null, person_type: "F" }, { id: "p2", name: "José Maria da Silva", fantasy_name: null, person_type: "F" }] },
      { trip_search_companies: [rpcRow("p2", "José Maria da Silva", "Patrocínio")] },
    );
    h.admin = fake.client;
    const offices = await sameCompanyOffices("p1");
    expect(offices.map((o) => o.id)).toEqual(["p1"]);
    expect(offices[0].individual).toBe(true);
    expect(fake.rpcCalls).toEqual([]);
  });

  it("never lists an individual as another office", async () => {
    const fake = fakeAdmin(
      {
        companies: [
          { id: "j", name: "José Ferreira Comércio de Café", fantasy_name: null, person_type: "J" },
          { id: "p", name: "José Maria da Silva", fantasy_name: null, person_type: "F" },
          { id: "w", name: "José Ferreira Armazém", fantasy_name: null, person_type: "J" },
        ],
      },
      { trip_search_companies: [rpcRow("p", "José Maria da Silva", "Patrocínio"), rpcRow("w", "José Ferreira Armazém", "Santos")] },
    );
    h.admin = fake.client;
    expect((await sameCompanyOffices("j")).map((o) => o.id)).toEqual(["j", "w"]);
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
