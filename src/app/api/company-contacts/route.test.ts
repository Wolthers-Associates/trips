import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, staff: true }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/viewer", () => ({
  getViewer: async () => (h.staff ? { kind: "staff", profileId: "u1", name: "D", email: "d@w.com" } : { kind: "client", userId: "u", email: "c@x.com" }),
}));

import { GET } from "./route";

const req = (id = "c1") => new NextRequest(`https://trips.wolthers.com/api/company-contacts?companyId=${id}`);

const rpcRow = (id: string, name: string, city: string) => ({ id, name, fantasy_name: null, city, state: "MG", country: "Brazil", address: null, latitude: null, longitude: null });
const company = (id: string, name: string, city: string) => ({ id, name, fantasy_name: null, city, state: "MG", address: null, latitude: null, longitude: null });
const contact = (id: string, company_id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, company_id, name, role: null, email: "e@x.com", phone: "1", is_active: true, ...extra });

function seed(opts: { companies?: Record<string, unknown>[]; rpc?: unknown[]; contacts?: Record<string, unknown>[]; failures?: Record<string, string> } = {}) {
  h.admin = fakeAdmin(
    {
      companies: opts.companies ?? [company("g", "Cooxupé", "Guaxupé")],
      contacts: opts.contacts ?? [
        contact("a", "g", "Zé"),
        contact("b", "g", "Ana", { role: "Quality" }),
        contact("c", "g", "Gone", { is_active: false }),
        contact("s1", "s", "Beto"),
        contact("l1", "a", "Carla"),
        contact("o", "z", "Other"),
      ],
    },
    { trip_search_companies: opts.rpc ?? [rpcRow("s", "COOXUPÉ", "Santos"), rpcRow("a", " cooxupe ", "Alfenas"), rpcRow("e", "Cooxupé Empty", "Empty")] },
    opts.failures,
  ).client;
}

describe("GET /api/company-contacts", () => {
  beforeEach(() => {
    h.staff = true;
    seed();
  });

  it("is staff only", async () => {
    h.staff = false;
    const res = await GET(req("g"));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Staff only" });
  });

  it("groups the visited office first, then the other offices by label, without email or phone", async () => {
    const body = await (await GET(req("g"))).json();
    expect(body.groups).toEqual([
      { companyId: "g", label: "Cooxupé", visited: true, contacts: [{ id: "b", name: "Ana", role: "Quality" }, { id: "a", name: "Zé", role: null }] },
      { companyId: "a", label: "Alfenas", visited: false, contacts: [{ id: "l1", name: "Carla", role: null }] },
      { companyId: "s", label: "Santos", visited: false, contacts: [{ id: "s1", name: "Beto", role: null }] },
    ]);
  });

  it("leaves out inactive contacts and offices with no active contacts", async () => {
    const body = await (await GET(req("g"))).json();
    expect(JSON.stringify(body)).not.toContain("Gone");
    expect(body.groups.map((g: { companyId: string }) => g.companyId)).not.toContain("e");
  });

  it("heads an office named like the visited one with its town alone, ignoring accents, capitals and spaces", async () => {
    const body = await (await GET(req("g"))).json();
    expect(body.groups.map((g: { label: string }) => g.label)).toEqual(["Cooxupé", "Alfenas", "Santos"]);
  });

  it("adds the office's own name to the town when it differs from the visited office's", async () => {
    seed({
      rpc: [
        { ...rpcRow("s", "Cooxupé Santos", "Santos"), fantasy_name: "Cooxupé Porto" },
        rpcRow("t", "Cooxupé Armazém", "Santos"),
        rpcRow("a", "Cooxupé", "Alfenas"),
        rpcRow("v", "Cooxupé Varginha", "Varginha"),
      ],
      contacts: [contact("g1", "g", "Ana"), contact("s1", "s", "Beto"), contact("t1", "t", "Rui"), contact("l1", "a", "Carla"), contact("v1", "v", "Vera")],
    });
    const body = await (await GET(req("g"))).json();
    expect(body.groups.map((g: { label: string }) => g.label)).toEqual([
      "Cooxupé", "Alfenas", "Santos · Cooxupé Armazém", "Santos · Cooxupé Porto", "Varginha · Cooxupé Varginha",
    ]);
  });

  it("uses the display name for an office with no town", async () => {
    seed({ rpc: [{ ...rpcRow("s", "Cooxupé Santos", ""), city: null }], contacts: [contact("s1", "s", "Beto")] });
    const body = await (await GET(req("g"))).json();
    expect(body.groups.map((g: { label: string }) => g.label)).toEqual(["Cooxupé Santos"]);
  });

  it("gives empty groups without a companyId or for an unknown company", async () => {
    expect(await (await GET(new NextRequest("https://trips.wolthers.com/api/company-contacts"))).json()).toEqual({ groups: [] });
    expect(await (await GET(req("nope"))).json()).toEqual({ groups: [] });
  });

  it("gives a 500 on a database error", async () => {
    seed({ failures: { "contacts:select": "boom" } });
    const res = await GET(req("g"));
    expect(res.status).toBe(500);
  });
});
