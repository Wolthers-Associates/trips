import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { suggestSuppliers } from "./suggest";

describe("suggestSuppliers", () => {
  it("maps ranked contract volumes", async () => {
    const fake = fakeAdmin({}, {
      trip_supplier_suggestions: [
        { company_id: "s1", name: "Exporter", city: "Patrocínio", state: "MG", bags: "8200", contracts: "14", last_visit: null },
        { company_id: "s2", name: "Coop", city: null, state: "SP", bags: 3100, contracts: 3, last_visit: "2024-08-01" },
      ],
    });
    h.admin = fake.client;
    const rows = await suggestSuppliers(["a"]);
    expect(fake.rpcCalls[0]).toEqual({ fn: "trip_supplier_suggestions", args: { p_client_ids: ["a"] } });
    expect(rows[0]).toEqual({ companyId: "s1", name: "Exporter", town: "Patrocínio, MG", bags: 8200, contracts: 14, lastVisit: null });
    expect(rows[1].town).toBe("SP");
  });

  it("returns nothing without clients", async () => {
    const fake = fakeAdmin({});
    h.admin = fake.client;
    expect(await suggestSuppliers([])).toEqual([]);
    expect(fake.rpcCalls).toEqual([]);
  });
});
