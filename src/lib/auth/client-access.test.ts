import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { accessFor, clientAccess, loadTravellers, type TravellerRow } from "./client-access";

const row = (o: Partial<TravellerRow> & { trip_id: string }): TravellerRow => ({
  company_id: null, guest_name: null, guest_email: null, user_profiles: null, contacts: null, ...o,
});
const contact = (email: string | null, company_id: string | null = null, name: string | null = null) => ({ name, email, company_id });

describe("accessFor", () => {
  it("matches an email whatever its case and spaces", () => {
    const rows = [row({ trip_id: "t1", guest_email: "thomas@johjoh.com" })];
    expect(accessFor(" Thomas@JohJoh.com ", rows)).not.toBeNull();
  });

  it("returns null for an email on no trip", () => {
    expect(accessFor("x@y.com", [row({ trip_id: "t1", guest_email: "thomas@johjoh.com" })])).toBeNull();
  });

  it("adds every trip a colleague from the same company took part in", () => {
    const rows = [
      row({ trip_id: "t1", company_id: "joh", guest_email: "thomas@johjoh.com" }),
      row({ trip_id: "t3", company_id: "joh", guest_email: "roger@johjoh.com" }),
      row({ trip_id: "t2", company_id: "joh", guest_email: "roger@johjoh.com" }),
      row({ trip_id: "t4", company_id: "nrd", guest_email: "ola@nrd.com" }),
    ];
    expect(accessFor("thomas@johjoh.com", rows)?.tripIds).toEqual(["t1", "t2", "t3"]);
  });

  it("returns the person's own companies, sorted", () => {
    const rows = [
      row({ trip_id: "t1", company_id: "b", guest_email: "p@x.com" }),
      row({ trip_id: "t2", company_id: "a", guest_email: "p@x.com" }),
      row({ trip_id: "t3", company_id: "c", guest_email: "q@x.com" }),
      row({ trip_id: "t4", guest_email: "p@x.com" }),
    ];
    expect(accessFor("p@x.com", rows)?.companyIds).toEqual(["a", "b"]);
  });

  it("a guest with no company sees only their own trips", () => {
    const rows = [
      row({ trip_id: "t1", guest_email: "g@x.com" }),
      row({ trip_id: "t2", guest_email: "g@x.com" }),
      row({ trip_id: "t3", guest_email: "other@x.com" }),
    ];
    expect(accessFor("g@x.com", rows)?.tripIds).toEqual(["t1", "t2"]);
  });

  it("one person under two companies sees both companies' trips", () => {
    const rows = [
      row({ trip_id: "t1", company_id: "a", guest_email: "p@x.com" }),
      row({ trip_id: "t2", company_id: "b", guest_email: "p@x.com" }),
      row({ trip_id: "t3", company_id: "a", guest_email: "q@x.com" }),
      row({ trip_id: "t4", company_id: "b", guest_email: "r@x.com" }),
      row({ trip_id: "t5", company_id: "c", guest_email: "s@x.com" }),
    ];
    expect(accessFor("p@x.com", rows)?.tripIds).toEqual(["t1", "t2", "t3", "t4"]);
  });

  it("reads the company from the contact card, then the sys account, when the row has none", () => {
    const rows = [
      row({ trip_id: "t1", contacts: contact("p@x.com", "a") }),
      row({ trip_id: "t2", contacts: contact("q@x.com", "a") }),
      row({ trip_id: "t3", user_profiles: { full_name: null, email: "r@x.com", linked_company_id: "a" } }),
      row({ trip_id: "t4", contacts: contact("z@x.com", "a"), user_profiles: { full_name: null, email: "w@x.com", linked_company_id: "b" } }),
      row({ trip_id: "t5", user_profiles: { full_name: null, email: "v@x.com", linked_company_id: "b" } }),
    ];
    expect(accessFor("p@x.com", rows)?.tripIds).toEqual(["t1", "t2", "t3", "t4"]);
    expect(accessFor("v@x.com", rows)?.tripIds).toEqual(["t5"]);
  });

  it("names the person from their sys account, then contact card, then guest name", () => {
    const withAll = row({
      trip_id: "t1", guest_name: "Guest", guest_email: "p@x.com",
      contacts: contact("p@x.com", null, "Contact"),
      user_profiles: { full_name: "Account", email: "p@x.com", linked_company_id: null },
    });
    expect(accessFor("p@x.com", [withAll])?.name).toBe("Account");
    expect(accessFor("p@x.com", [{ ...withAll, user_profiles: null }])?.name).toBe("Contact");
    expect(accessFor("p@x.com", [{ ...withAll, user_profiles: null, contacts: null }])?.name).toBe("Guest");
    expect(accessFor("p@x.com", [{ ...withAll, user_profiles: null, contacts: null, guest_name: null }])?.name).toBe("p@x.com");
  });
});

const tp = (id: string, o: Record<string, unknown>) => ({
  id, role: "traveller", company_id: null, guest_name: null, guest_email: null, user_profiles: null, contacts: null, ...o,
});

describe("loadTravellers", () => {
  it("reads only travellers, past 1,000 rows", async () => {
    const rows = Array.from({ length: 1205 }, (_, n) => tp(`p${n}`, { trip_id: "t1", role: n % 5 === 0 ? "staff" : "traveller" }));
    h.admin = fakeAdmin({ trip_people: rows }).client;
    const staff = rows.filter((r) => r.role === "staff").length;
    expect(await loadTravellers()).toHaveLength(1205 - staff);
  });
});

describe("clientAccess", () => {
  it("staff rows never count", async () => {
    h.admin = fakeAdmin({
      trip_people: [
        tp("p1", { trip_id: "t1", company_id: "joh", guest_email: "thomas@johjoh.com" }),
        tp("p2", { trip_id: "t9", role: "staff", guest_email: "thomas@johjoh.com" }),
        tp("p3", { trip_id: "t8", role: "staff", company_id: "joh" }),
        tp("p4", { trip_id: "t7", role: "staff", guest_email: "staff@wolthers.com" }),
      ],
    }).client;
    const access = await clientAccess("thomas@johjoh.com");
    expect(access?.tripIds).toEqual(["t1"]);
    expect(await clientAccess("staff@wolthers.com")).toBeNull();
  });
});
