import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { mergeOthers, pickCountry, suggestSuppliers, suppliersForTrip, tripCountry, type SupplierSuggestion } from "./suggest";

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

describe("other suppliers", () => {
  const listed: SupplierSuggestion = {
    companyId: "coox-santos", name: "Cooxupé", legalName: "Cooperativa Regional de Cafeicultores em Guaxupé Ltda",
    town: "Santos", state: "SP", bags: 30930, contracts: 9, lastVisit: null,
  };
  const row = (company_id: string, name: string, fantasy_name: string | null, bags_year: number, visits: number, last_visit: string | null = null) =>
    ({ company_id, name, fantasy_name, city: "Patrocínio", state: "MG", bags_year, visits, last_visit });

  it("leaves out a company already listed, by id or by another of its offices", () => {
    const out = mergeOthers([row("coox-santos", "Cooxupé", null, 9, 0), row("coox-gxp", "Cooxupé Guaxupé", "Cooxupé", 5, 3), row("dtc", "DaTerra Coffee", "DaTerra", 4000, 0)], [listed]);
    expect(out.map((o) => o.companyId)).toEqual(["dtc"]);
  });

  it("joins a company's offices into one row: the most visited office, everything added up", () => {
    const out = mergeOthers([row("ex-santos", "Expocaccer Santos", "Expocaccer", 12000, 0), row("ex-patro", "Expocaccer", "Expocaccer", 800, 2, "2026-11-03")], []);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ companyId: "ex-patro", name: "Expocaccer", bags: 0, lastVisit: "2026-11-03", other: { bagsYear: 12800, visits: 2 } });
  });

  it("ranks by bags this year, then by visits", () => {
    const out = mergeOthers([row("a", "Alfa Cafés", null, 0, 4), row("b", "Beta Cafés", null, 500, 0), row("c", "Gama Cafés", null, 0, 2)], []);
    expect(out.map((o) => o.companyId)).toEqual(["b", "a", "c"]);
  });

  it("puts the greyed ones after the ranked ones", async () => {
    h.admin = fakeAdmin({}, {
      trip_supplier_suggestions: [{ company_id: "a", name: "Exportadora X", fantasy_name: "XPORT", city: null, state: "MG", bags: 10, contracts: 1, last_visit: null }],
      trip_other_suppliers: [row("dtc", "DaTerra Coffee", "DaTerra", 4000, 0)],
    }).client;
    const out = await suppliersForTrip(["client"], "brazil");
    expect(out.map((o) => [o.companyId, Boolean(o.other)])).toEqual([["a", false], ["dtc", true]]);
  });

  it("shows the ranked ones alone when the greyed ones fail (their SQL not pasted yet)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    h.admin = {
      rpc: async (fn: string) =>
        fn === "trip_other_suppliers"
          ? { data: null, error: { message: "Could not find the function public.trip_other_suppliers" } }
          : { data: [{ company_id: "a", name: "X", fantasy_name: null, bags: 10, contracts: 1 }], error: null },
    };
    expect((await suppliersForTrip(["client"], "brazil")).map((o) => o.companyId)).toEqual(["a"]);
    error.mockRestore();
  });
});
