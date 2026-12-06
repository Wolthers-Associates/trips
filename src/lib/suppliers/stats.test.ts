import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";
import type { CompanyHit } from "@/lib/companies/search";

const h = vi.hoisted(() => ({ admin: null as unknown, offices: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/companies/offices", () => ({ sameCompanyOffices: h.offices }));

import { loadSupplierStats } from "./stats";

const office = (id: string, over: Partial<CompanyHit> = {}): CompanyHit => ({
  id, name: "Coop. Reg. dos Cafeic. Guaxupe", fantasyName: "COOXUPE", city: "Guaxupe", state: "MG",
  country: null, address: null, lat: null, lng: null, individual: false, ...over,
});
const row = { bags_year_all: "12400", contracts_year_all: 9, bags_year_clients: 3200, contracts_year_clients: 2, bags_3y_clients: 8800, last_visit: "2025-03-11" };

// One rpc row per office id; an office without one has no contracts.
function adminWith(rows: Record<string, Record<string, unknown>>) {
  const fake = fakeAdmin({});
  (fake.client as { rpc: unknown }).rpc = async (fn: string, args: { p_company_id: string }) => {
    fake.rpcCalls.push({ fn, args });
    return { data: rows[args.p_company_id] ? [rows[args.p_company_id]] : [], error: null };
  };
  h.admin = fake.client;
  return fake;
}

afterEach(() => h.offices.mockReset());

describe("loadSupplierStats", () => {
  it("maps the rpc row to numbers and names the supplier by its trade name", async () => {
    h.offices.mockResolvedValue([office("c1", { name: "Fazenda Legal Ltda", fantasyName: " Fazenda Sol ", city: "Franca", state: "SP" })]);
    const fake = adminWith({ c1: row });
    expect(await loadSupplierStats("c1", ["k1", "k2"])).toEqual({
      name: "Fazenda Sol",
      town: "Franca",
      state: "SP",
      bagsYearAll: 12400,
      contractsYearAll: 9,
      bagsYearClients: 3200,
      contractsYearClients: 2,
      bags3yClients: 8800,
      lastVisit: "2025-03-11",
    });
    expect(h.offices).toHaveBeenCalledWith("c1");
    expect(fake.rpcCalls).toEqual([{ fn: "trip_supplier_stats", args: { p_company_id: "c1", p_client_ids: ["k1", "k2"] } }]);
  });

  it("adds up every office of the company, so the visited office shows the contracts booked on another", async () => {
    // Cooxupé: the visit is to Guaxupe, the contracts are on the Santos office.
    h.offices.mockResolvedValue([office("gx"), office("santos", { city: "Santos", state: "SP" }), office("armazem", { city: "Monte Santo de Minas" })]);
    const fake = adminWith({
      santos: { ...row, last_visit: "2025-08-01" },
      armazem: { bags_year_all: 600, contracts_year_all: 1, bags_year_clients: 0, contracts_year_clients: 0, bags_3y_clients: 200, last_visit: null },
      gx: { bags_year_all: 0, contracts_year_all: 0, bags_year_clients: 0, contracts_year_clients: 0, bags_3y_clients: 0, last_visit: "2024-02-20" },
    });
    expect(await loadSupplierStats("gx", ["k1"])).toEqual({
      name: "COOXUPE",
      town: "Guaxupe",
      state: "MG",
      bagsYearAll: 13000,
      contractsYearAll: 10,
      bagsYearClients: 3200,
      contractsYearClients: 2,
      bags3yClients: 9000,
      lastVisit: "2025-08-01",
    });
    expect(fake.rpcCalls.map((c) => (c.args as { p_company_id: string }).p_company_id).sort()).toEqual(["armazem", "gx", "santos"]);
    expect(fake.rpcCalls.every((c) => c.fn === "trip_supplier_stats" && (c.args as { p_client_ids: string[] }).p_client_ids[0] === "k1")).toBe(true);
  });

  it("is null for a missing company, without asking for numbers", async () => {
    h.offices.mockResolvedValue([]);
    const fake = adminWith({ c1: row });
    expect(await loadSupplierStats("nope", [])).toBeNull();
    expect(fake.rpcCalls).toEqual([]);
  });

  it("falls back to zeros, no visit and a state only", async () => {
    h.offices.mockResolvedValue([office("c1", { name: "Co", fantasyName: null, city: null, state: "MG" })]);
    adminWith({});
    const s = await loadSupplierStats("c1", []);
    expect(s).toMatchObject({ name: "Co", town: null, state: "MG", bagsYearAll: 0, contractsYearClients: 0, bags3yClients: 0, lastVisit: null });
  });

  it("throws when the rpc fails for any office, rather than showing part of the numbers", async () => {
    h.offices.mockResolvedValue([office("c1"), office("c2")]);
    const fake = adminWith({ c1: row });
    (fake.client as { rpc: unknown }).rpc = async (_fn: string, args: { p_company_id: string }) =>
      args.p_company_id === "c2" ? { data: null, error: { message: "boom" } } : { data: [row], error: null };
    await expect(loadSupplierStats("c1", [])).rejects.toThrow(/boom/);
  });

  it("throws when the company read fails, rather than answering null", async () => {
    h.offices.mockImplementation(async () => {
      throw new Error("Company lookup failed: db down");
    });
    adminWith({});
    await expect(loadSupplierStats("c1", [])).rejects.toThrow(/db down/);
  });
});
