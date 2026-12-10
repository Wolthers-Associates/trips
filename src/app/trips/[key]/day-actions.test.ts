import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, staff: true, replanDay: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/planner/replan", () => ({ replanDay: h.replanDay }));
vi.mock("@/lib/auth/viewer", () => ({
  requireStaff: async () => {
    if (!h.staff) throw new Error("STAFF_ONLY");
    return { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" };
  },
}));

import { changeTripDaysAction } from "./day-actions";

const item = (id: string, day: string, over: Record<string, unknown> = {}) => ({ id, trip_id: "t1", group_id: "g1", day, end_day: null, kind: "visit", ...over });

function seed(items: Record<string, unknown>[] = [], dates = { start_date: "2026-12-13", end_date: "2026-12-18" }) {
  const fake = fakeAdmin({
    trips: [{ id: "t1", access_code: "K", ...dates }],
    trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }],
    trip_plan_items: items,
  });
  h.admin = fake.client;
  return fake;
}

describe("changeTripDaysAction", () => {
  beforeEach(() => {
    h.staff = true;
    h.replanDay.mockReset();
  });

  it("adds the day before the first and the day after the last, across months", async () => {
    const fake = seed([], { start_date: "2026-12-01", end_date: "2026-12-31" });
    expect(await changeTripDaysAction("K", "start", 1)).toEqual({ ok: true });
    expect(await changeTripDaysAction("K", "end", 1)).toEqual({ ok: true });
    expect(fake.tables.trips[0]).toMatchObject({ start_date: "2026-11-30", end_date: "2027-01-01" });
    expect(h.replanDay).not.toHaveBeenCalled();
  });

  it("takes the first day off with what was planned on it, and joins up the new first day", async () => {
    const fake = seed([item("a", "2026-12-13", { kind: "start" }), item("b", "2026-12-13", { kind: "drive" }), item("c", "2026-12-14")]);
    expect(await changeTripDaysAction("K", "start", -1)).toEqual({ ok: true });
    expect(fake.tables.trips[0]).toMatchObject({ start_date: "2026-12-14", end_date: "2026-12-18" });
    expect(fake.tables.trip_plan_items.map((r) => r.id)).toEqual(["c"]);
    expect([...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort()).toEqual(["2026-12-14", "2026-12-15"]);
  });

  it("takes the last day off", async () => {
    const fake = seed([item("a", "2026-12-18", { kind: "finish" }), item("c", "2026-12-17")]);
    expect(await changeTripDaysAction("K", "end", -1)).toEqual({ ok: true });
    expect(fake.tables.trips[0]).toMatchObject({ end_date: "2026-12-17" });
    expect(fake.tables.trip_plan_items.map((r) => r.id)).toEqual(["c"]);
  });

  it("refuses to take a day that a flight runs over, and changes nothing", async () => {
    const fake = seed([item("f", "2026-12-17", { kind: "flight", end_day: "2026-12-18" })]);
    expect(await changeTripDaysAction("K", "end", -1)).toEqual({ ok: false, error: "A flight or event runs over that day. Change its days in Edit first." });
    expect(fake.tables.trips[0]).toMatchObject({ end_date: "2026-12-18" });
    expect(fake.tables.trip_plan_items).toHaveLength(1);

    seed([item("f", "2026-12-13", { kind: "flight", end_day: "2026-12-14" })]);
    expect((await changeTripDaysAction("K", "start", -1)).ok).toBe(false);
  });

  it("keeps a one-day trip's day", async () => {
    seed([], { start_date: "2026-12-13", end_date: "2026-12-13" });
    expect(await changeTripDaysAction("K", "start", -1)).toEqual({ ok: false, error: "A trip keeps at least one day." });
  });

  it("is staff only", async () => {
    h.staff = false;
    const fake = seed();
    expect((await changeTripDaysAction("K", "end", 1)).ok).toBe(false);
    expect(fake.tables.trips[0]).toMatchObject({ end_date: "2026-12-18" });
  });
});
