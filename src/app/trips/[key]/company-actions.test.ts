import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, staff: true, replanFor: vi.fn(), twins: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/planner/replan-scope", () => ({ replanFor: h.replanFor }));
vi.mock("@/lib/companies/search", () => ({ searchCompanies: async () => h.twins }));
vi.mock("@/lib/auth/viewer", () => ({
  requireStaff: async () => {
    if (!h.staff) throw new Error("STAFF_ONLY");
    return { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" };
  },
}));

import { createCompanyAction, createSiteAction } from "./company-actions";
import { emptyAddress } from "@/lib/companies/new-company";

const company = { ...emptyAddress(), name: "Sítio Novo Ltda", fantasyName: "Sítio Novo", role: "supplier" as const, street: "Estrada do Café", town: "Cabo Verde", state: "mg" };
const site = { ...emptyAddress(), name: "Fazenda Boa Vista", town: "Guaxupé", state: "MG", pin: "" };

beforeEach(() => {
  h.staff = true;
  h.twins = [];
  h.replanFor.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("createCompanyAction", () => {
  it("makes the company in sys as sys does: a real roles array, active, a company, Brazil", async () => {
    const fake = fakeAdmin({ companies: [] });
    h.admin = fake.client;
    const result = await createCompanyAction(company);
    expect(result.ok).toBe(true);
    const row = fake.tables.companies[0];
    expect(row).toMatchObject({
      name: "Sítio Novo Ltda", fantasy_name: "Sítio Novo", trading_roles: ["seller"], is_active: true, person_type: "J",
      street: "Estrada do Café", street_number: null, city: "Cabo Verde", state: "MG", country: "Brazil",
    });
    expect(Array.isArray(row.trading_roles)).toBe(true);
    expect(result.ok && result.value).toMatchObject({ existed: false, company: { id: row.id, fantasyName: "Sítio Novo", city: "Cabo Verde" } });
  });

  it("makes a buyer a buyer", async () => {
    const fake = fakeAdmin({ companies: [] });
    h.admin = fake.client;
    await createCompanyAction({ ...company, role: "buyer" });
    expect(fake.tables.companies[0].trading_roles).toEqual(["buyer"]);
  });

  it("gives back the company already in sys, same name and town, instead of a second one", async () => {
    const fake = fakeAdmin({ companies: [] });
    h.admin = fake.client;
    h.twins = [{ id: "old", name: "SITIO NOVO LTDA", fantasyName: null, city: "Cabo Verde", state: "MG", country: null, address: null, lat: null, lng: null, individual: false }];
    expect(await createCompanyAction(company)).toMatchObject({ ok: true, value: { existed: true, company: { id: "old" } } });
    expect(fake.tables.companies).toHaveLength(0);
  });

  it("needs a name and a town, and is staff only", async () => {
    h.admin = fakeAdmin({ companies: [] }).client;
    expect(await createCompanyAction({ ...company, name: " " })).toEqual({ ok: false, error: "Give the company a name." });
    expect(await createCompanyAction({ ...company, town: "" })).toEqual({ ok: false, error: "Give at least the town." });
    h.staff = false;
    expect(await createCompanyAction(company)).toMatchObject({ ok: false, error: "Only signed-in Wolthers staff can change the plan." });
  });
});

describe("createSiteAction", () => {
  const seed = () => {
    const fake = fakeAdmin({
      trips: [{ id: "t1", access_code: "RIC-DEC26" }],
      trip_plan_items: [
        { id: "v1", trip_id: "t1", group_id: "g1", day: "2026-12-14", kind: "visit", company_id: "co1", lat: -1, lng: -1, location_precision: "city" },
        { id: "m1", trip_id: "t1", group_id: "g1", day: "2026-12-14", kind: "meal", company_id: null },
      ],
      company_locations: [],
    });
    h.admin = fake.client;
    return fake;
  };

  it("saves a site at its pin and moves the visit there, then replans the day", async () => {
    const fake = seed();
    vi.stubGlobal("fetch", vi.fn());
    expect(await createSiteAction("v1", { ...site, pin: "-21.31, -46.73" })).toEqual({ ok: true });
    expect(fake.tables.company_locations[0]).toMatchObject({
      company_id: "co1", name: "Fazenda Boa Vista", city: "Guaxupé", state_province: "MG", country: "Brazil",
      latitude: -21.31, longitude: -46.73, is_headquarters: false, is_active: true,
    });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({
      company_location_id: fake.tables.company_locations[0].id, lat: -21.31, lng: -46.73, town: "Guaxupé", location_precision: "address",
    });
    expect(h.replanFor).toHaveBeenCalledWith("t1", "g1", ["visit"], ["2026-12-14"]);
  });

  it("finds a site with no street or pin by its name on Google Places, in its town", async () => {
    const fake = seed();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ places: [{ id: "p", displayName: { text: "Fazenda Boa Vista" }, location: { latitude: -21.2, longitude: -46.6 }, addressComponents: [{ longText: "Guaxupé", types: ["locality"] }] }] }),
    }));
    expect(await createSiteAction("v1", site)).toEqual({ ok: true });
    expect(fake.tables.company_locations[0]).toMatchObject({ latitude: -21.2, longitude: -46.6 });
  });

  it("refuses a site Google can't place, rather than put it at the town centre", async () => {
    const fake = seed();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ places: [] }) }));
    expect(await createSiteAction("v1", site)).toEqual({
      ok: false, error: "Google can't find that spot. Add the street and number, or paste a pin from Google Maps.",
    });
    expect(fake.tables.company_locations).toHaveLength(0);
  });

  it("refuses a pin that isn't one, and an item that isn't a company visit", async () => {
    seed();
    expect(await createSiteAction("v1", { ...site, pin: "near the church" })).toMatchObject({ ok: false, error: expect.stringContaining("-21.31, -46.73") });
    expect(await createSiteAction("m1", { ...site, pin: "-21.31, -46.73" })).toMatchObject({ ok: false, error: "That item is no longer in the plan. Reload the page." });
  });
});
