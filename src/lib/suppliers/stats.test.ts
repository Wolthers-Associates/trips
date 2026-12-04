import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { loadSupplierStats } from "./stats";

const row = { bags_year_all: "12400", contracts_year_all: 9, bags_year_clients: 3200, contracts_year_clients: 2, bags_3y_clients: 8800, last_visit: "2025-03-11" };

describe("loadSupplierStats", () => {
  it("maps the rpc row to numbers and names the supplier", async () => {
    const fake = fakeAdmin(
      { companies: [{ id: "c1", name: "Fazenda Legal Ltda", fantasy_name: " Fazenda Sol ", city: "Franca", state: "SP" }] },
      { trip_supplier_stats: [row] },
    );
    h.admin = fake.client;
    expect(await loadSupplierStats("c1", ["k1", "k2"])).toEqual({
      name: "Fazenda Sol",
      legalName: "Fazenda Legal Ltda",
      town: "Franca",
      state: "SP",
      bagsYearAll: 12400,
      contractsYearAll: 9,
      bagsYearClients: 3200,
      contractsYearClients: 2,
      bags3yClients: 8800,
      lastVisit: "2025-03-11",
    });
    expect(fake.rpcCalls).toEqual([{ fn: "trip_supplier_stats", args: { p_company_id: "c1", p_client_ids: ["k1", "k2"] } }]);
  });

  it("is null for a missing company", async () => {
    h.admin = fakeAdmin({ companies: [] }, { trip_supplier_stats: [row] }).client;
    expect(await loadSupplierStats("nope", [])).toBeNull();
  });

  it("falls back to zeros, no visit and a state only", async () => {
    h.admin = fakeAdmin({ companies: [{ id: "c1", name: "Co", fantasy_name: null, city: null, state: "MG" }] }, { trip_supplier_stats: [] }).client;
    const s = await loadSupplierStats("c1", []);
    expect(s).toMatchObject({ name: "Co", town: null, state: "MG", bagsYearAll: 0, contractsYearClients: 0, bags3yClients: 0, lastVisit: null });
  });

  it("throws when the rpc fails", async () => {
    const fake = fakeAdmin({ companies: [{ id: "c1", name: "Co", fantasy_name: null, city: null, state: null }] });
    (fake.client as { rpc: unknown }).rpc = async () => ({ data: null, error: { message: "boom" } });
    h.admin = fake.client;
    await expect(loadSupplierStats("c1", [])).rejects.toThrow(/boom/);
  });

  it("throws when the company read fails, rather than answering null", async () => {
    h.admin = fakeAdmin({ companies: [] }, {}, { "companies:select": "db down" }).client;
    await expect(loadSupplierStats("c1", [])).rejects.toThrow(/db down/);
  });
});
