import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, staff: true }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/viewer", () => ({
  getViewer: async () => (h.staff ? { kind: "staff", profileId: "u1", name: "D", email: "d@w.com" } : { kind: "client", userId: "u", email: "c@x.com" }),
}));

import { GET } from "./route";

const req = (id: string | null = "c1") => new NextRequest(`https://trips.wolthers.com/api/company-address${id === null ? "" : `?companyId=${id}`}`);

const row = (extra: Record<string, unknown> = {}) => ({
  id: "c1", name: "COOP. REG. DOS CAFEIC. GUAXUPE", fantasy_name: "COOXUPE",
  street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy", zip_code: null, city: "Guaxupe", state: "MG", country: null, address: null,
  ...extra,
});

function seed(companies: Record<string, unknown>[] = [row()], failures: Record<string, string> = {}) {
  h.admin = fakeAdmin({ companies }, {}, failures).client;
}

describe("GET /api/company-address", () => {
  beforeEach(() => {
    h.staff = true;
    seed();
  });

  it("gives a staff member the company's address from sys", async () => {
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      name: "COOXUPE",
      address: { street: "Rod. BR 146", number: "100", area: "Japy", zip: "", town: "Guaxupe", state: "MG", country: "" },
    });
  });

  it("fills Street from the old address column when street is empty", async () => {
    seed([row({ street: null, address: "Rua Manoel Joaquim 1" })]);
    const body = await (await GET(req())).json();
    expect(body.address.street).toBe("Rua Manoel Joaquim 1");
  });

  it("is staff only", async () => {
    h.staff = false;
    const res = await GET(req());
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Staff only" });
  });

  it("asks for a company id", async () => {
    const res = await GET(req(null));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "companyId is required" });
  });

  it("says when the company is gone", async () => {
    const res = await GET(req("nope"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  it("reports a failed read", async () => {
    seed([row()], { "companies:select": "boom" });
    const res = await GET(req());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Could not load the address" });
  });
});
