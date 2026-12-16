import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({
  admin: null as unknown, staff: true, replanDay: vi.fn(), durationS: 13_820, searchPlaces: vi.fn(async (_kind: string, _near: unknown) => []),
  locateCompany: vi.fn(async (_c?: unknown) => ({ lat: -22, lng: -47, town: "Campinas", precision: "address" })),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/planner/replan", () => ({ replanDay: h.replanDay }));
vi.mock("@/lib/routing/legs", () => ({
  getLeg: async () => ({ distanceM: 200_000, durationS: h.durationS, roadNames: [], polyline: "", isEstimate: false }),
}));
vi.mock("@/lib/geo/locate", () => ({ locateCompany: h.locateCompany }));
vi.mock("@/lib/places/search", () => ({ searchPlaces: h.searchPlaces }));
vi.mock("@/lib/auth/viewer", () => ({
  getViewer: async () => ({ kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" }),
  requireStaff: async () => {
    if (!h.staff) throw new Error("STAFF_ONLY");
    return { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" };
  },
}));

import { addBlockAction, addMealAction, deleteItemAction, nearbyAirportsAction, searchPlacesTextAction, updateBlockAction } from "./block-actions";
import { runPlanEdit } from "@/lib/plan-edits/run";
import { addNextVisitAction, addVisitAction, moveItemAction, setFarmNightAction, setMealPlaceAction, setOvernightAction, suggestPlacesAction } from "./actions";

const tivoli = { name: "Tivoli São Paulo", placeId: "p1", lat: -23.6, lng: -46.7, town: "São Paulo" };
const DAYS = ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];

function seed(items: Record<string, unknown>[] = []) {
  const fake = fakeAdmin({
    trips: [{ id: "t1", access_code: "K", start_date: "2026-12-13", end_date: "2026-12-18", start_place: { label: "Old", lat: 1, lng: 2 } }],
    trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }],
    companies: [{ id: "c1", name: "Fazenda Alpha", fantasy_name: null }],
    trip_plan_items: items,
  });
  h.admin = fake.client;
  return fake;
}

const prev = (over: Record<string, unknown> = {}) => ({
  id: "p", trip_id: "t1", group_id: "g1", day: "2026-12-14", kind: "start", starts_at: "05:00", ends_at: "05:15",
  title: "x", lat: -23.5, lng: -46.6, place_name: "A", ...over,
});

describe("an edit the phone sends twice", () => {
  const ID = "3f0c2f3e-8a51-4c9e-9d0f-5b1f6f3f2a10";
  beforeEach(() => {
    h.staff = true;
  });

  it("adds the item once, under the id it came with", async () => {
    const fake = seed();
    const first = await addMealAction("K", "2026-12-14", 720, ID);
    expect(first).toEqual({ ok: true, value: { id: ID } });
    expect(await addMealAction("K", "2026-12-14", 720, ID)).toEqual(first);
    await addVisitAction("K", "c1", { day: "2026-12-15", startMin: 600 }, "3f0c2f3e-8a51-4c9e-9d0f-5b1f6f3f2a11");
    await addVisitAction("K", "c1", { day: "2026-12-15", startMin: 600 }, "3f0c2f3e-8a51-4c9e-9d0f-5b1f6f3f2a11");
    await setOvernightAction("K", "g1", "2026-12-15", { ...tivoli } as never, "3f0c2f3e-8a51-4c9e-9d0f-5b1f6f3f2a12");
    await setOvernightAction("K", "g1", "2026-12-15", { ...tivoli } as never, "3f0c2f3e-8a51-4c9e-9d0f-5b1f6f3f2a12");
    expect(fake.tables.trip_plan_items.map((i) => i.kind).sort()).toEqual(["meal", "overnight", "visit"]);
  });

  it("refuses an id that isn't one, or that belongs to another trip", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fake = seed([{ ...prev(), id: ID, trip_id: "t2" }]);
    expect((await addMealAction("K", "2026-12-14", 720, "x")).ok).toBe(false);
    expect((await addMealAction("K", "2026-12-14", 720, ID)).ok).toBe(false);
    expect(fake.tables.trip_plan_items).toHaveLength(1);
  });

  it("is done when the item was already deleted", async () => {
    seed();
    expect(await runPlanEdit({ name: "deleteItem", args: [ID] })).toEqual({ ok: true });
  });
});

describe("block actions", () => {
  beforeEach(() => {
    h.staff = true;
    h.durationS = 13_820;
    h.replanDay.mockReset();
  });

  it("adds a pickup at the clicked time, snapped, and makes it the trip's start", async () => {
    const fake = seed();
    const res = await addBlockAction("K", "start", tivoli, { day: "2026-12-14", startMin: 307 });
    expect(res).toEqual({ ok: true, value: { id: expect.any(String), title: "Pick up · Tivoli São Paulo" } });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({
      kind: "start", starts_at: "05:00", ends_at: "05:15", place_name: "Tivoli São Paulo", location_precision: "place", sort: 0,
    });
    expect((fake.tables.trips[0].start_place as { label: string }).label).toBe("Tivoli São Paulo");
    expect([...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort()).toEqual(DAYS);
  });

  it("places the next destination at arrival, rounded up to 5", async () => {
    const fake = seed([prev()]);
    const res = await addBlockAction("K", "stop", tivoli, { afterItemId: "p" });
    expect(res.ok).toBe(true);
    expect(fake.tables.trip_plan_items[1]).toMatchObject({ kind: "stop", day: "2026-12-14", starts_at: "09:10", ends_at: "09:40" });
  });

  it("never places a next destination past 23:45", async () => {
    h.durationS = 3 * 3600;
    const fake = seed([prev({ kind: "visit", starts_at: "20:30", ends_at: "22:30" })]);
    await addBlockAction("K", "stop", tivoli, { afterItemId: "p" });
    expect(fake.tables.trip_plan_items[1]).toMatchObject({ day: "2026-12-14", starts_at: "23:45", ends_at: "23:59" });
  });

  it("a mid-trip pickup doesn't move the trip's start", async () => {
    const fake = seed([prev({ kind: "visit", day: "2026-12-14", starts_at: "09:00", ends_at: "11:00" })]);
    await addBlockAction("K", "start", tivoli, { day: "2026-12-16", startMin: 480 });
    expect((fake.tables.trips[0].start_place as { label: string }).label).toBe("Old");
  });

  it("refuses a day outside the trip", async () => {
    seed();
    expect(await addBlockAction("K", "stop", tivoli, { day: "2026-12-30", startMin: 600 })).toEqual({ ok: false, error: "That day is outside the trip." });
  });

  it("names the meal by its time: dinner from 18:00, breakfast in the morning", async () => {
    const fake = seed();
    await addMealAction("K", "2026-12-14", 19 * 60);
    await addMealAction("K", "2026-12-15", 7 * 60);
    expect(fake.tables.trip_plan_items.map((i) => i.title)).toEqual(["Dinner", "Breakfast"]);
  });

  it("renames a lunch dragged into the evening to dinner, keeping its restaurant", async () => {
    const fake = seed([prev({ id: "m", kind: "meal", starts_at: "12:00", ends_at: "13:00", title: "Lunch · Fazenda" })]);
    expect(await moveItemAction("m", "2026-12-14", 19 * 60)).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ title: "Dinner · Fazenda", starts_at: "19:00" });
  });

  it("adds a lunch with no place and no replan", async () => {
    const fake = seed();
    const res = await addMealAction("K", "2026-12-14", 12 * 60 + 5);
    expect(res.ok).toBe(true);
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ kind: "meal", title: "Lunch", starts_at: "12:00", ends_at: "13:00" });
    expect(h.replanDay).not.toHaveBeenCalled();
  });

  it("adds a company as the next destination at arrival", async () => {
    const fake = seed([prev()]);
    expect(await addVisitAction("K", "c1", { afterItemId: "p" })).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[1]).toMatchObject({ kind: "visit", starts_at: "09:10", ends_at: "11:10" });
  });

  describe("a ticked supplier goes after the last block", () => {
    // The drive is 3h50 (h.durationS).
    const visit = (over: Record<string, unknown> = {}) =>
      prev({ id: "v", kind: "visit", starts_at: "09:10", ends_at: "11:10", title: "Cooxupé", company_id: "c9", ...over });

    it("arrives after the drive from the trip's last block, a drop-off aside", async () => {
      const fake = seed([
        prev({ id: "early", day: "2026-12-13", kind: "visit", starts_at: "14:00", ends_at: "16:00" }),
        prev(),
        visit(),
        prev({ id: "f", kind: "finish", starts_at: "20:00", ends_at: "20:15" }),
      ]);
      expect(await addNextVisitAction("K", "c1")).toEqual({ ok: true });
      expect(fake.tables.trip_plan_items.at(-1)).toMatchObject({ kind: "visit", company_id: "c1", day: "2026-12-14", starts_at: "15:05", ends_at: "17:05" });
    });

    it("starts the next morning at 09:00 when it would end after 18:00", async () => {
      const fake = seed([visit({ starts_at: "14:00", ends_at: "16:00" })]);
      expect(await addNextVisitAction("K", "c1")).toEqual({ ok: true });
      expect(fake.tables.trip_plan_items.at(-1)).toMatchObject({ day: "2026-12-15", starts_at: "09:00", ends_at: "11:00" });
    });

    it("says so when the trip has no day left", async () => {
      const fake = seed([visit({ day: "2026-12-18", starts_at: "14:00", ends_at: "16:00" })]);
      expect(await addNextVisitAction("K", "c1")).toEqual({ ok: false, error: "No day left in the trip for Fazenda Alpha. Drag it into a day instead." });
      expect(fake.tables.trip_plan_items).toHaveLength(1);
    });

    it("needs something planned to go after", async () => {
      seed();
      expect(await addNextVisitAction("K", "c1")).toEqual({ ok: false, error: "Nothing is planned yet to add it after. Plan route first, or drag it into a day." });
    });
  });

  it("locates a new visit by sys's street fields", async () => {
    const fake = fakeAdmin({
      trips: [{ id: "t1", access_code: "K", start_date: "2026-12-13", end_date: "2026-12-18", start_place: { label: "Old", lat: 1, lng: 2 } }],
      trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }],
      companies: [{ id: "c1", name: "Fazenda Alpha", fantasy_name: null, street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy", city: "Guaxupe", state: "MG" }],
      trip_plan_items: [],
    });
    h.admin = fake.client;
    await addVisitAction("K", "c1", { day: "2026-12-14", startMin: 600 });
    expect(h.locateCompany).toHaveBeenCalledWith(expect.objectContaining({ address: "Rod. BR 146, 100, Japy" }));
  });

  it("adds a visit to our own office as confirmed, and a supplier's as proposed", async () => {
    const fake = fakeAdmin({
      trips: [{ id: "t1", access_code: "K", start_date: "2026-12-13", end_date: "2026-12-18", start_place: { label: "Old", lat: 1, lng: 2 } }],
      trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }],
      companies: [
        { id: "cw", name: "Wolthers & Associates Ltda", fantasy_name: "Wolthers", city: "Santos", state: "SP" },
        { id: "c1", name: "Fazenda Alpha", fantasy_name: null, city: "Guaxupe", state: "MG" },
      ],
      trip_plan_items: [],
    });
    h.admin = fake.client;
    expect(await addVisitAction("K", "cw", { day: "2026-12-14", startMin: 600 })).toEqual({ ok: true });
    expect(await addVisitAction("K", "c1", { day: "2026-12-15", startMin: 600 })).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items.map((r) => [r.company_id, r.status])).toEqual([["cw", "confirmed"], ["c1", "proposed"]]);
  });

  it("moving a pickup rebuilds every day", async () => {
    seed([prev()]);
    expect(await moveItemAction("p", "2026-12-14", 360)).toEqual({ ok: true });
    expect([...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort()).toEqual(DAYS);
  });

  it("moving a multi-day row is refused before anything changes", async () => {
    const fake = seed([prev({ kind: "event", end_day: "2026-12-16", day: "2026-12-14" })]);
    expect(await moveItemAction("p", "2026-12-15", 600)).toEqual({ ok: false, error: "Change this one's days and times in Edit." });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ day: "2026-12-14", starts_at: "05:00" });
    expect(h.replanDay).not.toHaveBeenCalled();
  });

  it("places the next destination after a flight lands, from its arrival airport", async () => {
    const fake = seed([prev({
      kind: "flight", day: "2026-12-14", end_day: "2026-12-15", starts_at: "21:40", ends_at: "13:05",
      to_place: { label: "ZRH", lat: -23.5, lng: -46.6, town: "Zürich", placeId: null },
    })]);
    await addBlockAction("K", "stop", tivoli, { afterItemId: "p" });
    expect(fake.tables.trip_plan_items[1]).toMatchObject({ day: "2026-12-15", starts_at: "17:00" });
  });

  describe("a new trip start is mirrored before the days are rebuilt", () => {
    // What the trip's start_place said each time a day was rebuilt.
    function watchStart(fake: ReturnType<typeof seed>) {
      const seen: string[] = [];
      h.replanDay.mockImplementation(async () => {
        seen.push((fake.tables.trips[0].start_place as { label: string }).label);
      });
      return seen;
    }

    it("when a pickup is added", async () => {
      const fake = seed([prev()]);
      const seen = watchStart(fake);
      await addBlockAction("K", "start", tivoli, { day: "2026-12-13", startMin: 480 });
      expect(seen.length).toBeGreaterThan(0);
      expect(new Set(seen)).toEqual(new Set(["Tivoli São Paulo"]));
    });

    it("when a pickup is edited", async () => {
      const fake = seed([prev({ place_name: "Tivoli São Paulo", day: "2026-12-15" })]);
      const seen = watchStart(fake);
      await updateBlockAction("p", { place: { name: "Hotel Unique", placeId: "p9", lat: -23.5, lng: -46.6, town: "São Paulo" } });
      expect(new Set(seen)).toEqual(new Set(["Hotel Unique"]));
    });

    it("when a pickup is dragged", async () => {
      const fake = seed([prev({ place_name: "A" }), prev({ id: "q", day: "2026-12-16", place_name: "B" })]);
      const seen = watchStart(fake);
      await moveItemAction("q", "2026-12-13", 480);
      expect(new Set(seen)).toEqual(new Set(["B"]));
    });
  });

  it("is staff only", async () => {
    seed();
    h.staff = false;
    expect(await addMealAction("K", "2026-12-14", 720)).toEqual({ ok: false, error: "Only signed-in Wolthers staff can change the plan." });
  });

  it("refuses a kind that is not a pickup, stop or drop-off", async () => {
    const fake = seed();
    expect(await addBlockAction("K", "visit" as never, tivoli, { day: "2026-12-14", startMin: 600 })).toEqual({
      ok: false, error: "Only pick-ups, stops and drop-offs are edited here.",
    });
    expect(fake.tables.trip_plan_items).toHaveLength(0);
  });

  it("reports a failed visit insert instead of success", async () => {
    const fake = fakeAdmin(
      { trips: [{ id: "t1", access_code: "K", start_date: "2026-12-13", end_date: "2026-12-18" }], trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }], companies: [{ id: "c1", name: "Fazenda Alpha", fantasy_name: null }], trip_plan_items: [] },
      {},
      { "trip_plan_items:insert": "boom" },
    );
    h.admin = fake.client;
    expect(await addVisitAction("K", "c1", { day: "2026-12-14", startMin: 600 })).toEqual({ ok: false, error: "Something went wrong. Try again, or reload the page." });
    expect(h.replanDay).not.toHaveBeenCalled();
  });

  const stop = (over: Record<string, unknown> = {}) =>
    prev({ id: "s1", kind: "stop", day: "2026-12-15", starts_at: "10:00", ends_at: "10:30", title: "Pick up · Tivoli São Paulo", place_name: "Tivoli São Paulo", ...over });

  it("moves a stop to another day and rebuilds both days and the ones after", async () => {
    const fake = seed([stop()]);
    expect(await updateBlockAction("s1", { day: "2026-12-17" })).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ day: "2026-12-17", starts_at: "10:00", ends_at: "10:30" });
    expect([...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort()).toEqual(["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
  });

  it("keeps the length when only the start changes", async () => {
    const fake = seed([stop()]);
    await updateBlockAction("s1", { startMin: 660 });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ starts_at: "11:00", ends_at: "11:30" });
  });

  it("refuses an end before the start", async () => {
    const fake = seed([stop()]);
    expect(await updateBlockAction("s1", { startMin: 600, endMin: 540 })).toEqual({ ok: false, error: "The end time must be after the start time." });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ starts_at: "10:00", ends_at: "10:30" });
  });

  it("refuses a day outside the trip", async () => {
    seed([stop()]);
    expect(await updateBlockAction("s1", { day: "2026-12-30" })).toEqual({ ok: false, error: "That day is outside the trip." });
  });

  it("renames a default title when the place changes", async () => {
    const fake = seed([stop({ kind: "start" })]);
    await updateBlockAction("s1", { place: { name: "Hotel Unique", placeId: "p9", lat: -23.5, lng: -46.6, town: "São Paulo" } });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ title: "Pick up · Hotel Unique", place_name: "Hotel Unique", place_id: "p9" });
  });

  it("keeps a custom title when the place changes, and a blank title keeps the old one", async () => {
    const fake = seed([stop({ kind: "start", title: "Meet the group" })]);
    await updateBlockAction("s1", { title: "   ", place: { name: "Hotel Unique", placeId: null, lat: 1, lng: 2, town: null } });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ title: "Meet the group", place_name: "Hotel Unique" });
  });

  it("refuses to edit a visit here", async () => {
    seed([stop({ kind: "visit" })]);
    expect(await updateBlockAction("s1", { title: "x" })).toEqual({ ok: false, error: "Only pick-ups, stops and drop-offs are edited here." });
  });

  it("deletes a confirmed visit and its answer", async () => {
    const fake = seed([stop({ kind: "visit", status: "confirmed", status_note: "yes" })]);
    expect(await deleteItemAction("s1")).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items).toHaveLength(0);
    expect([...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort()).toEqual(["2026-12-15", "2026-12-16"]);
  });

  it("deleting a three-day event rebuilds each of its days and the one after", async () => {
    const fake = seed([{ id: "e1", trip_id: "t1", group_id: "g1", kind: "event", day: "2026-12-14", end_day: "2026-12-16", starts_at: "09:00", ends_at: "17:00", title: "World of Coffee", lat: -23.5, lng: -46.6 }]);
    expect(await deleteItemAction("e1")).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items).toHaveLength(0);
    expect([...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort()).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"]);
  });

  it("refuses to delete a drive", async () => {
    const fake = seed([stop({ kind: "drive" })]);
    expect(await deleteItemAction("s1")).toEqual({ ok: false, error: "Drives are calculated from the plan and can't be deleted." });
    expect(fake.tables.trip_plan_items).toHaveLength(1);
  });

  it("deleting the finish rebuilds every day and leaves end_place", async () => {
    const fake = seed([stop({ kind: "finish" })]);
    fake.tables.trips[0].end_place = { label: "GRU", lat: 1, lng: 2 };
    expect(await deleteItemAction("s1")).toEqual({ ok: true });
    expect([...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort()).toEqual(DAYS);
    expect(fake.tables.trips[0].end_place).toEqual({ label: "GRU", lat: 1, lng: 2 });
  });

  describe("finding a place by name", () => {
    const googleOk = { ok: true, json: async () => ({ places: [] }) } as Response;
    afterEach(() => vi.restoreAllMocks());

    it("doesn't call Google for fewer than 3 letters", async () => {
      const spy = vi.spyOn(globalThis, "fetch");
      seed();
      expect(await searchPlacesTextAction("K", "ti", { lodging: true, day: "2026-12-14" })).toEqual({ ok: true, value: [] });
      expect(await searchPlacesTextAction("K", "  ti ", { lodging: true, day: "2026-12-14" })).toEqual({ ok: true, value: [] });
      expect(spy).not.toHaveBeenCalled();
    });

    it("is staff only", async () => {
      h.staff = false;
      const spy = vi.spyOn(globalThis, "fetch");
      seed();
      expect(await searchPlacesTextAction("K", "tivoli", { lodging: true, day: "2026-12-14" })).toMatchObject({ ok: false });
      expect(spy).not.toHaveBeenCalled();
    });

    it("biases to the day's last block", async () => {
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(googleOk);
      seed([
        prev({ id: "a", starts_at: "08:00", ends_at: "08:15", lat: -23.5, lng: -46.6 }),
        prev({ id: "b", kind: "stop", starts_at: "11:00", ends_at: "11:30", lat: -22.9, lng: -47.1 }),
      ]);
      expect(await searchPlacesTextAction("K", "tivoli", { lodging: true, day: "2026-12-14" })).toEqual({ ok: true, value: [] });
      const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string);
      expect(body.locationBias.circle.center).toEqual({ latitude: -22.9, longitude: -47.1 });
      expect(body.includedType).toBe("lodging");
    });

    it("gives each hit the clock it is on, and asks for airports when told to", async () => {
      const zrh = { id: "zrh", displayName: { text: "Zürich Airport" }, formattedAddress: "Kloten", location: { latitude: 47.46, longitude: 8.55 }, addressComponents: [{ longText: "Kloten", types: ["locality"] }], types: ["airport"] };
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, json: async () => ({ places: [zrh] }) } as Response);
      seed();
      const res = await searchPlacesTextAction("K", "zurich", { lodging: false, day: "2026-12-14", kind: "airport" });
      // Our airport list has it; Google's same airport, 1 km off, isn't listed twice.
      expect(res).toEqual({ ok: true, value: [expect.objectContaining({ placeId: "iata:ZRH", name: "Zürich Airport (ZRH)", zone: "Europe/Zurich" })] });
      expect(JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string).includedType).toBe("airport");
    });

    it("finds an airport by its town or code when Google doesn't, and keeps Google's others", async () => {
      const farm = { id: "g1", displayName: { text: "Aeródromo Fazenda X" }, formattedAddress: "Prata", location: { latitude: -19.3, longitude: -48.9 }, types: ["airport"] };
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, json: async () => ({ places: [farm] }) } as Response);
      seed();
      const byTown = await searchPlacesTextAction("K", "Uberlandia airport", { lodging: false, day: "2026-12-14", kind: "airport" });
      expect(byTown.ok && byTown.value!.map((h) => h.placeId)).toEqual(["iata:UDI", "g1"]);
      const byCode = await searchPlacesTextAction("K", "udi", { lodging: false, day: "2026-12-14", kind: "airport" });
      expect(byCode.ok && byCode.value![0]).toMatchObject({ placeId: "iata:UDI", town: "Uberlândia", zone: "America/Sao_Paulo" });
    });

    it("still finds our airports when Google fails", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false, status: 500, text: async () => "" } as Response);
      seed();
      const res = await searchPlacesTextAction("K", "UDI", { lodging: false, day: "2026-12-14", kind: "airport" });
      expect(res.ok && res.value![0].placeId).toBe("iata:UDI");
    });

    it("lists the airports with flights nearest the day's last block", async () => {
      seed([prev({ id: "b", kind: "stop", starts_at: "11:00", ends_at: "11:30", lat: -18.98, lng: -46.34 })]);
      const res = await nearbyAirportsAction("K", { day: "2026-12-14" });
      expect(res.ok && res.value!.map((h) => h.placeId).slice(0, 3)).toEqual(["iata:AAX", "iata:UBA", "iata:UDI"]);
      expect(res.ok && res.value![0].address).toMatch(/^AAX · Araxá, MG · \d+ km away$/);
    });

    it("biases to the after-item's place first", async () => {
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(googleOk);
      seed([
        prev({ id: "a", starts_at: "08:00", ends_at: "08:15", lat: -23.5, lng: -46.6 }),
        prev({ id: "b", kind: "stop", starts_at: "11:00", ends_at: "11:30", lat: -22.9, lng: -47.1 }),
      ]);
      await searchPlacesTextAction("K", "tivoli", { lodging: false, day: "2026-12-14", afterItemId: "a" });
      const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string);
      expect(body.locationBias.circle.center).toEqual({ latitude: -23.5, longitude: -46.6 });
    });

    it("says so when Google fails", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false, status: 403 } as Response);
      seed();
      expect(await searchPlacesTextAction("K", "tivoli", { lodging: true, day: "2026-12-14" })).toEqual({
        ok: false,
        error: "Google search isn't answering. Try again in a minute.",
      });
    });

    it("sets a hotel on a day with no blocks", async () => {
      const fake = seed();
      const hit = { placeId: "h1", name: "Hotel Unique", address: "a", lat: -23.5, lng: -46.6, rating: null, ratingCount: 0, town: "São Paulo" };
      expect(await setOvernightAction("K", "g1", "2026-12-14", hit)).toEqual({ ok: true });
      expect(fake.tables.trip_plan_items.find((i) => i.kind === "overnight")).toMatchObject({ town: "São Paulo", place_name: "Hotel Unique" });
    });
  });
  describe("a night at a farm house", () => {
    const visit = (over: Record<string, unknown> = {}) => ({
      id: "v", trip_id: "t1", group_id: "g1", day: "2026-12-14", kind: "visit", starts_at: "09:00", ends_at: "18:00",
      title: "Fazenda Alpha", company_id: "c1", town: "Guaxupé", lat: -21.3, lng: -46.7, location_precision: "address", ...over,
    });

    it("sleeps where the trip's visit to the farm is, replacing the night's hotel", async () => {
      const fake = seed([visit(), { id: "o", trip_id: "t1", group_id: "g1", day: "2026-12-14", kind: "overnight", title: "Overnight · Ibis", place_id: "h1", lat: -21.29, lng: -46.71 }]);
      h.locateCompany.mockClear();
      expect(await setFarmNightAction("K", "g1", "2026-12-14", "c1")).toEqual({ ok: true });
      const nights = fake.tables.trip_plan_items.filter((i) => i.kind === "overnight");
      expect(nights).toHaveLength(1);
      expect(nights[0]).toMatchObject({ title: "Overnight · Fazenda Alpha (farm house)", company_id: "c1", lat: -21.3, lng: -46.7, town: "Guaxupé" });
      expect(nights[0].place_id ?? null).toBeNull();
      expect(h.locateCompany).not.toHaveBeenCalled();
    });

    it("places a farm not visited on the trip the way a new visit would be", async () => {
      const fake = seed();
      expect(await setFarmNightAction("K", "g1", "2026-12-14", "c1")).toEqual({ ok: true });
      expect(fake.tables.trip_plan_items.find((i) => i.kind === "overnight")).toMatchObject({ lat: -22, lng: -47, town: "Campinas", company_id: "c1" });
    });

    it("says so when sys can't place the farm", async () => {
      seed();
      h.locateCompany.mockResolvedValueOnce(null as never);
      expect(await setFarmNightAction("K", "g1", "2026-12-14", "c1")).toEqual({ ok: false, error: "That company has no address or city in sys yet." });
    });
  });

  describe("a hotel for the night after a flight", () => {
    const zrh = { label: "Zurich Airport", lat: 47.46, lng: 8.55, town: "Kloten" };
    const cph = { label: "Copenhagen Airport", lat: 55.62, lng: 12.65, town: "Kastrup" };
    const row = (over: Record<string, unknown>) => ({ trip_id: "t1", group_id: "g1", day: "2026-12-14", ...over });
    // Thu: a meeting in Zürich, then ZRH → CPH the same day.
    const zurichDay = () => [
      row({ id: "m", kind: "visit", starts_at: "09:00", ends_at: "11:00", title: "Meeting", place_name: "Office", town: "Zürich", lat: 47.37, lng: 8.54 }),
      row({ id: "f", kind: "flight", starts_at: "16:40", ends_at: "18:30", title: "Flight ZRH → CPH", place_name: zrh.label, town: zrh.town, lat: zrh.lat, lng: zrh.lng, to_place: cph }),
    ];
    // An overnight flight that lands on the 15th, with nothing else that day.
    const landing = () => [
      row({ id: "f", kind: "flight", end_day: "2026-12-15", starts_at: "21:40", ends_at: "13:05", title: "Flight CPH → ZRH", place_name: cph.label, town: cph.town, lat: cph.lat, lng: cph.lng, to_place: zrh }),
    ];
    const hotelOn = (day: string) => ({ kind: "hotel" as const, day, groupId: "g1" });
    afterEach(() => vi.restoreAllMocks());
    beforeEach(() => h.searchPlaces.mockClear());

    it("suggests hotels near where the flight lands", async () => {
      seed(zurichDay());
      expect(await suggestPlacesAction("K", hotelOn("2026-12-14"))).toEqual({ ok: true, value: [] });
      expect(h.searchPlaces).toHaveBeenCalledWith("hotel", expect.objectContaining({ lat: cph.lat, lng: cph.lng }));
    });

    it("suggests hotels where an overnight flight lands, on a landing day with nothing else", async () => {
      seed(landing());
      await suggestPlacesAction("K", hotelOn("2026-12-15"));
      expect(h.searchPlaces).toHaveBeenCalledWith("hotel", expect.objectContaining({ lat: zrh.lat, lng: zrh.lng }));
    });

    it("biases a hotel search to where the flight lands", async () => {
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, json: async () => ({ places: [] }) } as Response);
      seed(zurichDay());
      await searchPlacesTextAction("K", "hotel", { lodging: true, day: "2026-12-14" });
      const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string);
      expect(body.locationBias.circle.center).toEqual({ latitude: cph.lat, longitude: cph.lng });
    });

    it("names the night's town after where the flight lands", async () => {
      const fake = seed(zurichDay());
      const hit = { placeId: "h1", name: "Hotel Ottilia", address: "a", lat: 55.67, lng: 12.55, rating: null, ratingCount: 0, town: null };
      expect(await setOvernightAction("K", "g1", "2026-12-14", hit)).toEqual({ ok: true });
      expect(fake.tables.trip_plan_items.find((i) => i.kind === "overnight")).toMatchObject({ town: "Kastrup" });
    });
  });

  describe("a meal after a drive", () => {
    const row = (over: Record<string, unknown>) => ({ trip_id: "t1", group_id: "g1", day: "2026-12-14", ...over });
    // Picked up at GRU at 14:00, driven to the hotel in Guaxupé 15:00–18:00, dinner at 18:30 with no place yet.
    const day = () => [
      row({ id: "s", kind: "start", starts_at: "14:00", ends_at: "15:00", title: "Pick up · GRU", place_name: "GRU", town: "Guarulhos", lat: -23.43, lng: -46.47 }),
      row({ id: "d", kind: "drive", starts_at: "15:00", ends_at: "18:00", title: "Drive", sort: 1 }),
      row({ id: "n", kind: "overnight", title: "Overnight · Hotel", place_id: "hotel", place_name: "Hotel Guaxupé", town: "Guaxupé", lat: -21.3, lng: -46.7, sort: 99 }),
      row({ id: "m", kind: "meal", starts_at: "18:30", ends_at: "19:30", title: "Dinner" }),
    ];
    beforeEach(() => h.searchPlaces.mockClear());

    it("looks for dinner where the drive went, not at the airport it left", async () => {
      seed(day());
      await suggestPlacesAction("K", { kind: "meal", day: "2026-12-14", itemId: "m", startMin: 1110 });
      expect(h.searchPlaces).toHaveBeenCalledWith("dinner", expect.objectContaining({ lat: -21.3, lng: -46.7 }));
    });

    it("searches a restaurant by name near where the drive went", async () => {
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        json: async () => ({ places: [{ id: "r1", displayName: { text: "Cantina" }, formattedAddress: "Rua A", location: { latitude: -21.31, longitude: -46.7 } }] }),
      } as Response);
      seed(day());
      const res = await suggestPlacesAction("K", { kind: "meal", day: "2026-12-14", itemId: "m", startMin: 1110 }, "cantina");
      const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string);
      expect(body.textQuery).toBe("cantina");
      expect(body.locationBias.circle.center).toEqual({ latitude: -21.3, longitude: -46.7 });
      expect(res).toMatchObject({ ok: true, value: [{ placeId: "r1", name: "Cantina", usedCount: 0 }] });
      expect(h.searchPlaces).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    // The 14th is a Monday; dinner is at 18:30.
    const tueToSun = [0, 2, 3, 4, 5, 6].map((day) => ({ open: { day, hour: 11, minute: 0 }, close: { day, hour: 23, minute: 0 } }));
    const everyDay = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ open: { day, hour: 11, minute: 0 }, close: { day, hour: 23, minute: 0 } }));
    const lunchOnly = [1].map((day) => ({ open: { day, hour: 11, minute: 0 }, close: { day, hour: 15, minute: 0 } }));

    it("leaves out restaurants usually shut at the meal's time, keeping those with no hours", async () => {
      const place = (placeId: string, hours: unknown) => ({ placeId, name: placeId, address: "", lat: -21.3, lng: -46.7, rating: 4, ratingCount: 9, hours });
      h.searchPlaces.mockResolvedValueOnce([place("shut-mondays", tueToSun), place("open", everyDay), place("lunch-only", lunchOnly), place("unknown", null)] as never);
      seed(day());
      const res = await suggestPlacesAction("K", { kind: "meal", day: "2026-12-14", itemId: "m", startMin: 1110 });
      expect(res.ok && res.value!.map((p) => p.placeId).sort()).toEqual(["open", "unknown"]);
    });

    it("says when a restaurant found by name is usually shut then", async () => {
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
        ok: true,
        json: async () => ({ places: [{ id: "r1", displayName: { text: "Cantina" }, location: { latitude: -21.31, longitude: -46.7 }, regularOpeningHours: { periods: tueToSun } }] }),
      } as Response);
      seed(day());
      const res = await suggestPlacesAction("K", { kind: "meal", day: "2026-12-14", itemId: "m", startMin: 1110 }, "cantina");
      expect(res).toMatchObject({ ok: true, value: [{ placeId: "r1", closed: "Closed Mondays" }] });
      spy.mockRestore();
    });

    it("names the meal by its time when the restaurant is picked", async () => {
      const fake = seed(day());
      const hit = { placeId: "r1", name: "Cantina", address: "a", lat: -21.3, lng: -46.7, rating: null, ratingCount: 0 };
      expect(await setMealPlaceAction("m", hit)).toEqual({ ok: true });
      expect(fake.tables.trip_plan_items.find((i) => i.id === "m")).toMatchObject({ title: "Dinner · Cantina" });
    });
  });
});
