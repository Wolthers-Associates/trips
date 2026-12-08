import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, staff: true, replanDay: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/planner/replan", () => ({ replanDay: h.replanDay }));
vi.mock("@/lib/routing/legs", () => ({
  getLeg: async () => ({ distanceM: 200_000, durationS: 3600, roadNames: [], polyline: "", isEstimate: false }),
}));
vi.mock("@/lib/auth/viewer", () => ({
  getViewer: async () => ({ kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" }),
  requireStaff: async () => {
    if (!h.staff) throw new Error("STAFF_ONLY");
    return { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" };
  },
}));

import { addEventAction, addLegAction, addStopByAction, setArriveByAction, updateEventAction, updateLegAction } from "./leg-actions";
import type { EventInput, LegInput } from "@/lib/trips/legs";

const gru = { name: "Aeroporto Internacional de São Paulo/Guarulhos", placeId: "g", lat: -23.43, lng: -46.47, town: "Guarulhos", types: ["airport"] };
const zrh = { name: "Zurich Airport", placeId: "z", lat: 47.46, lng: 8.55, town: "Zürich", types: ["airport"] };
const flight: LegInput = { kind: "flight", from: gru, to: zrh, leaves: { day: "2026-09-15", min: 21 * 60 + 40 }, lands: { day: "2026-09-16", min: 13 * 60 + 5 }, bookingRef: "ABC123" };
const expo: EventInput = { title: "SCA Expo", organiser: "SCA", venue: null, firstDay: "2026-09-16", lastDay: "2026-09-18", fromMin: 540, toMin: 1020 };

function seed(items: Record<string, unknown>[] = []) {
  const fake = fakeAdmin({
    trips: [{ id: "t1", access_code: "K", start_date: "2026-09-14", end_date: "2026-09-20" }],
    trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }],
    trip_plan_items: items,
  });
  h.admin = fake.client;
  return fake;
}
const replanned = () => [...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort();

describe("leg actions", () => {
  beforeEach(() => {
    h.staff = true;
    h.replanDay.mockReset();
  });

  it("addLegAction writes the flight row with to_place and end_day", async () => {
    const fake = seed();
    const res = await addLegAction("K", flight);
    expect(res).toEqual({ ok: true, value: { id: expect.any(String) } });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({
      kind: "flight", day: "2026-09-15", starts_at: "21:40", end_day: "2026-09-16", ends_at: "13:05",
      title: "Flight GRU → ZRH", place_name: gru.name, lat: gru.lat, booking_ref: "ABC123", location_precision: "place",
      to_place: { label: zrh.name, lat: zrh.lat, lng: zrh.lng, town: "Zürich", placeId: "z" },
    });
    expect(replanned()).toEqual(["2026-09-15", "2026-09-16", "2026-09-17"]);
  });

  it("a same-day leg has no end_day", async () => {
    const fake = seed();
    await addLegAction("K", { ...flight, kind: "train", from: zrh, to: { ...zrh, name: "Basel SBB", lat: 47.55, lng: 7.59, types: [] }, leaves: { day: "2026-09-16", min: 480 }, lands: { day: "2026-09-16", min: 600 } });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ kind: "train", end_day: null });
    expect(fake.tables.trip_plan_items[0].title).toMatch(/^Train /);
  });

  it("refuses a leg that lands before it leaves, writing nothing", async () => {
    const fake = seed();
    const res = await addLegAction("K", { ...flight, lands: { day: "2026-09-15", min: 22 * 60 } });
    expect(res).toEqual({ ok: false, error: "Lands before it leaves: check the days and times." });
    expect(fake.tables.trip_plan_items).toHaveLength(0);
  });

  it("is staff only", async () => {
    seed();
    h.staff = false;
    expect((await addLegAction("K", flight)).ok).toBe(false);
  });

  it("updateLegAction rewrites the row and replans old and new days", async () => {
    const fake = seed();
    const added = await addLegAction("K", flight);
    const id = (added as { value: { id: string } }).value.id;
    h.replanDay.mockReset();
    const res = await updateLegAction(id, { ...flight, leaves: { day: "2026-09-18", min: 600 }, lands: { day: "2026-09-18", min: 1380 } });
    expect(res).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ day: "2026-09-18", end_day: null, starts_at: "10:00" });
    expect(replanned()).toEqual(["2026-09-15", "2026-09-16", "2026-09-17", "2026-09-18", "2026-09-19"]);
  });

  it("updateLegAction refuses a row that is not a leg", async () => {
    seed([{ id: "e", trip_id: "t1", group_id: "g1", day: "2026-09-16", kind: "event", title: "x" }]);
    expect(await updateLegAction("e", flight)).toEqual({ ok: false, error: "Only pick-ups, stops and drop-offs are edited here." });
  });

  it("addEventAction writes a multi-day event", async () => {
    const fake = seed();
    const res = await addEventAction("K", expo);
    expect(res.ok).toBe(true);
    expect(fake.tables.trip_plan_items[0]).toMatchObject({
      kind: "event", title: "SCA Expo", subtitle: "SCA", day: "2026-09-16", end_day: "2026-09-18", starts_at: "09:00", ends_at: "17:00", place_name: null,
    });
    expect(replanned()).toEqual(["2026-09-16", "2026-09-17", "2026-09-18", "2026-09-19"]);
  });

  it("addEventAction with a venue and one day", async () => {
    const fake = seed();
    await addEventAction("K", { ...expo, lastDay: "2026-09-16", venue: zrh });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ end_day: null, place_name: zrh.name, lat: zrh.lat, location_precision: "place" });
  });

  it("refuses a bad event", async () => {
    const fake = seed();
    expect(await addEventAction("K", { ...expo, toMin: 100 })).toEqual({ ok: false, error: "Ends before it starts." });
    expect(fake.tables.trip_plan_items).toHaveLength(0);
  });

  it("updateEventAction refuses a leg row, and edits an event", async () => {
    const fake = seed();
    const l = (await addLegAction("K", flight)) as { value: { id: string } };
    expect((await updateEventAction(l.value.id, expo)).ok).toBe(false);
    const e = (await addEventAction("K", expo)) as { value: { id: string } };
    expect(await updateEventAction(e.value.id, { ...expo, title: "SCA 2" })).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[1]).toMatchObject({ title: "SCA 2" });
  });

  it("setArriveByAction sets and clears arrive_by, replanning the day", async () => {
    const fake = seed([{ id: "s", trip_id: "t1", group_id: "g1", day: "2026-09-16", kind: "stop", title: "x" }]);
    expect(await setArriveByAction("s", "walk")).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0].arrive_by).toBe("walk");
    expect(replanned()).toContain("2026-09-16");
    await setArriveByAction("s", null);
    expect(fake.tables.trip_plan_items[0].arrive_by).toBeNull();
  });

  it("setArriveByAction on a three-day event replans each of its days and the one after", async () => {
    seed([{ id: "e", trip_id: "t1", group_id: "g1", day: "2026-09-16", end_day: "2026-09-18", kind: "event", title: "SCA Expo" }]);
    expect(await setArriveByAction("e", "walk")).toEqual({ ok: true });
    expect(replanned()).toEqual(["2026-09-16", "2026-09-17", "2026-09-18", "2026-09-19"]);
  });

  it("addStopByAction sets arrive_by for a walk only", async () => {
    const fake = seed();
    const at = { day: "2026-09-16", startMin: 600 };
    const walked = await addStopByAction("K", zrh, at, "walk");
    expect(walked).toEqual({ ok: true, value: { id: expect.any(String), title: expect.any(String) } });
    expect(fake.tables.trip_plan_items[0].arrive_by).toBe("walk");
    await addStopByAction("K", zrh, at, "drive");
    expect(fake.tables.trip_plan_items[1].arrive_by ?? null).toBeNull();
  });
});
