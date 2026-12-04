import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, staff: true }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/viewer", () => ({
  getViewer: async () => (h.staff ? { kind: "staff", profileId: "u1", name: "D", email: "d@w.com" } : { kind: "client", userId: "u", email: "c@x.com" }),
}));

import { GET } from "./route";

const req = () => new NextRequest("https://trips.wolthers.com/api/company-contacts?companyId=c1");

describe("GET /api/company-contacts", () => {
  beforeEach(() => {
    h.staff = true;
    h.admin = fakeAdmin({
      contacts: [
        { id: "a", company_id: "c1", name: "Zé", role: null, email: "z@x.com", phone: "1", is_active: true },
        { id: "b", company_id: "c1", name: "Ana", role: "Quality", email: "a@x.com", phone: "2", is_active: true },
        { id: "c", company_id: "c1", name: "Gone", role: null, email: null, phone: null, is_active: false },
        { id: "d", company_id: "c2", name: "Other", role: null, email: null, phone: null, is_active: true },
      ],
    }).client;
  });

  it("is staff only", async () => {
    h.staff = false;
    const res = await GET(req());
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Staff only" });
  });

  it("lists the company's active contacts by name, without email or phone", async () => {
    const body = await (await GET(req())).json();
    expect(body.contacts).toEqual([
      { id: "b", name: "Ana", role: "Quality" },
      { id: "a", name: "Zé", role: null },
    ]);
  });
});
