import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { pickCountry, suggestSuppliers, tripCountry } from "./suggest";

describe("pickCountry", () => {
  it("picks the most common country key, first seen wins a tie", () => {
    expect(pickCountry(["Brazil", "Brasil", "Colombia"])).toBe("brazil");
    expect(pickCountry(["Colombia", "Brazil"])).toBe("colombia");
    expect(pickCountry(["Colombia", "Colombia", "Brazil"])).toBe("colombia");
  });
  it("falls back to brazil", () => {
    expect(pickCountry([null, " "])).toBe("brazil");
    expect(pickCountry([])).toBe("brazil");
  });
});

describe("tripCountry", () => {
  it("reads the companies' countries", async () => {
    const fake = fakeAdmin({ companies: [{ id: "a", country: "Colombia" }, { id: "b", country: "Colombia" }, { id: "c", country: "Brazil" }] });
    h.admin = fake.client;
    expect(await tripCountry(["a", "b", "c"])).toBe("colombia");
  });
  it("does not query without ids", async () => {
    const fake = fakeAdmin({});
    h.admin = fake.client;
    expect(await tripCountry([])).toBe("brazil");
    expect(fake.calls).toEqual([]);
  });
});

describe("suggestSuppliers", () => {
  it("maps ranked contract volumes with display names", async () => {
    const fake = fakeAdmin({}, {
      trip_supplier_suggestions: [
        { company_id: "a", name: "Exportadora X Ltda", fantasy_name: "XPORT", city: "Patrocínio", state: "MG", bags: "8200", contracts: "14", last_visit: null },
        { company_id: "s2", name: "Coop", fantasy_name: " ", city: null, state: "SP", bags: 3100, contracts: 3, last_visit: "2024-08-01" },
      ],
    });
    h.admin = fake.client;
    const rows = await suggestSuppliers(["k"], "brazil");
    expect(fake.rpcCalls[0]).toEqual({ fn: "trip_supplier_suggestions", args: { p_client_ids: ["k"], p_country: "brazil" } });
    expect(rows[0]).toEqual({ companyId: "a", name: "XPORT", legalName: "Exportadora X Ltda", town: "Patrocínio", state: "MG", bags: 8200, contracts: 14, lastVisit: null });
    expect(rows[1].name).toBe("Coop");
    expect(rows[1].town).toBeNull();
    expect(rows[1].state).toBe("SP");
  });

  it("returns nothing without clients", async () => {
    const fake = fakeAdmin({});
    h.admin = fake.client;
    expect(await suggestSuppliers([], "brazil")).toEqual([]);
    expect(fake.rpcCalls).toEqual([]);
  });
});
