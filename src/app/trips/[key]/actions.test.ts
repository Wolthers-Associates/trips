import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, staff: true, replanDay: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/planner/replan", () => ({ replanDay: h.replanDay }));
vi.mock("@/lib/auth/viewer", () => ({
  getViewer: async () => (h.staff ? { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" } : { kind: "public" }),
  requireStaff: async () => {
    if (!h.staff) throw new Error("STAFF_ONLY");
    return { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" };
  },
}));

import { moveItemAction, renameTripAction, renameTripKeyAction, setVisitHostAction } from "./actions";

function seed() {
  const fake = fakeAdmin({
    trips: [
      { id: "t1", access_code: "JOH-JUL27", title: "Old", start_date: "2027-07-06", end_date: "2027-07-09" },
      { id: "t2", access_code: "SCTA-2025", start_date: "2025-09-29", end_date: "2025-10-03" },
    ],
    trip_key_aliases: [],
    trip_plan_items: [{ id: "i1", trip_id: "t1", group_id: "g1", day: "2027-07-07", kind: "visit", starts_at: "13:30:00", ends_at: "16:30:00" }],
  });
  h.admin = fake.client;
  return fake;
}

describe("calendar actions", () => {
  beforeEach(() => {
    h.staff = true;
    h.replanDay.mockReset();
  });

  it("moves a visit, keeping its length and snapping to 15 minutes", async () => {
    const fake = seed();
    expect(await moveItemAction("i1", "2027-07-08", 607)).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ day: "2027-07-08", starts_at: "10:00", ends_at: "13:00" });
    // Both days, and each following day whose morning drive starts from them.
    expect([...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort()).toEqual(["2027-07-07", "2027-07-08", "2027-07-09"]);
  });

  it("refuses a day outside the trip", async () => {
    seed();
    expect(await moveItemAction("i1", "2027-07-12", 600)).toEqual({ ok: false, error: "That day is outside the trip." });
  });

  it("is staff only", async () => {
    seed();
    h.staff = false;
    expect(await moveItemAction("i1", "2027-07-08", 600)).toEqual({ ok: false, error: "Only signed-in Wolthers staff can change the plan." });
  });

  it("renames a key and keeps the old one as an alias", async () => {
    const fake = seed();
    expect(await renameTripKeyAction("JOH-JUL27", "joh-2027")).toEqual({ ok: true, value: "JOH-2027" });
    expect(fake.tables.trips[0].access_code).toBe("JOH-2027");
    expect(fake.tables.trip_key_aliases).toEqual([expect.objectContaining({ key: "JOH-JUL27", trip_id: "t1" })]);
  });

  it("refuses a key another trip already uses", async () => {
    seed();
    expect(await renameTripKeyAction("JOH-JUL27", "SCTA-2025")).toEqual({ ok: false, error: "Another trip already uses that key." });
  });

  it("renames a trip and marks it changed", async () => {
    const fake = seed();
    expect(await renameTripAction("JOH-JUL27", "  New name  ")).toEqual({ ok: true });
    expect(fake.tables.trips[0].title).toBe("New name");
    expect(fake.tables.trips[0].plan_updated_at).toBeTruthy();
  });

  it("refuses an empty or too long name", async () => {
    const fake = seed();
    expect(await renameTripAction("JOH-JUL27", "   ")).toEqual({ ok: false, error: "Give the trip a name." });
    expect(await renameTripAction("JOH-JUL27", "x".repeat(121))).toEqual({ ok: false, error: "Keep the name under 120 characters." });
    expect(fake.tables.trips[0].title).toBe("Old");
  });

  it("rename is staff only", async () => {
    seed();
    h.staff = false;
    expect(await renameTripAction("JOH-JUL27", "New")).toEqual({ ok: false, error: "Only signed-in Wolthers staff can change the plan." });
  });

  it("sets, refuses and clears a visit's host", async () => {
    const fake = seed();
    Object.assign(fake.tables.trip_plan_items[0], { company_id: "c1" });
    fake.tables.contacts = [
      { id: "h1", company_id: "c1", name: "João" },
      { id: "h2", company_id: "c2", name: "Elsewhere" },
    ];
    expect(await setVisitHostAction("i1", "h2")).toEqual({ ok: false, error: "That contact is no longer in sys for this company." });
    expect(fake.tables.trip_plan_items[0].host_contact_id).toBeUndefined();
    expect(await setVisitHostAction("i1", "h1")).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0].host_contact_id).toBe("h1");
    expect(await setVisitHostAction("i1", null)).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0].host_contact_id).toBeNull();
  });
});
