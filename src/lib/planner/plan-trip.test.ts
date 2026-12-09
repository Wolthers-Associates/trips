import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({
  admin: null as unknown,
  locateCompany: vi.fn(),
  computeDurationMatrix: vi.fn(),
  getLeg: vi.fn(),
  replanGroup: vi.fn(),
}));
vi.mock("@/lib/planner/replan-scope", () => ({ replanGroup: h.replanGroup }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/geo/locate", () => ({ locateCompany: h.locateCompany }));
vi.mock("@/lib/routing/google", () => ({ computeDurationMatrix: h.computeDurationMatrix }));
vi.mock("@/lib/routing/legs", () => ({
  getLeg: h.getLeg,
  estimateLeg: () => ({ distanceM: 1000, durationS: 600, roadNames: [], polyline: "", isEstimate: true }),
}));

import { planTrip } from "./plan-trip";

const companyRow = (id: string, name: string, city: string) => ({
  id, name, fantasy_name: null, city, state: "MG", country: "Brazil", address: null, latitude: null, longitude: null,
});

function seed(
  existingItems: Record<string, unknown>[] = [],
  { notes = [], companies = [], failures = {} }: { notes?: Record<string, unknown>[]; companies?: Record<string, unknown>[]; failures?: Record<string, string> } = {},
) {
  const fake = fakeAdmin(
    {
      trips: [{ id: "t1", start_date: "2027-07-06", end_date: "2027-07-08", start_place: { label: "Santos", lat: -23.96, lng: -46.33 }, end_place: null }],
      companies: [companyRow("a", "Cooxupé", "Guaxupé"), companyRow("b", "Exporter", "Varginha"), companyRow("c", "Lost Farm", ""), ...companies],
      trip_plan_items: existingItems,
      company_visit_notes: notes,
    },
    {},
    failures,
  );
  h.admin = fake.client;
  return fake;
}

const note = (id: string, planItemId: string | null, companyId: string) => ({
  id,
  plan_item_id: planItemId,
  company_id: companyId,
  trip_id: "t1",
  visit_day: "2027-07-06",
  visit_title: "Old visit",
  content: { type: "doc", content: [] },
  body_text: `Text of ${id}`,
  template: null,
  share_with_host: true,
  author_profile_id: "u1",
  author_email: null,
  author_name: "Daniel",
  created_at: "2027-07-06T15:00:00Z",
  updated_at: "2027-07-06T15:00:00Z",
});

describe("planTrip", () => {
  beforeEach(() => {
    h.locateCompany.mockReset();
    h.computeDurationMatrix.mockReset();
    h.getLeg.mockReset();
    h.replanGroup.mockReset();
    h.locateCompany.mockImplementation(async (c: { id: string; city: string }) =>
      c.id === "c" ? null : { lat: c.id === "a" ? -21.3 : -21.55, lng: -46, town: c.city, precision: "address" },
    );
    h.computeDurationMatrix.mockImplementation(async (pts: unknown[]) => pts.map((_, i) => pts.map((__, j) => Math.abs(i - j) * 3600)));
    h.getLeg.mockResolvedValue({ distanceM: 100_000, durationS: 5400, roadNames: ["Fernão Dias"], polyline: "p", isEstimate: false });
  });

  it("plans located hosts and reports the one it could not place", async () => {
    const fake = seed();
    const result = await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b", "c"], replace: false });
    expect(result.status).toBe("planned");
    expect(result.unlocated).toEqual([{ companyId: "c", name: "Lost Farm" }]);
    const visits = fake.tables.trip_plan_items.filter((i) => i.kind === "visit");
    expect(visits.map((v) => v.company_id).sort()).toEqual(["a", "b"]);
    expect(visits.every((v) => v.status === "proposed" && v.group_id === "g1")).toBe(true);
    const drive = fake.tables.trip_plan_items.find((i) => i.kind === "drive")!;
    expect(drive).toMatchObject({ road_names: ["Fernão Dias"], distance_m: 100_000, duration_s: 5400, polyline: "p" });
    expect(fake.calls.some((c) => c.table === "trips" && c.op === "update")).toBe(true);
  });

  it("locates companies by sys's street fields", async () => {
    h.admin = fakeAdmin({
      trips: [{ id: "t1", start_date: "2027-07-06", end_date: "2027-07-08", start_place: { label: "Santos", lat: -23.96, lng: -46.33 }, end_place: null }],
      companies: [{ ...companyRow("a", "Cooxupé", "Guaxupé"), street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy" }],
      trip_plan_items: [],
    }).client;
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: false });
    expect(h.locateCompany).toHaveBeenCalledWith(expect.objectContaining({ id: "a", address: "Rod. BR 146, 100, Japy" }));
  });

  it("asks before replacing an existing plan", async () => {
    const fake = seed([{ id: "old", trip_id: "t1", group_id: "g1", kind: "visit" }]);
    const result = await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: false });
    expect(result.status).toBe("needs_confirm");
    expect(fake.calls.some((c) => c.op === "delete" || c.op === "insert")).toBe(false);
  });

  it("replaces the group's items when confirmed", async () => {
    const fake = seed([{ id: "old", trip_id: "t1", group_id: "g1", kind: "visit" }]);
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true });
    expect(fake.tables.trip_plan_items.find((i) => i.id === "old")).toBeUndefined();
    expect(fake.tables.trip_plan_items.some((i) => i.company_id === "a")).toBe(true);
  });

  it("still plans when the duration matrix fails", async () => {
    const fake = seed();
    h.computeDurationMatrix.mockImplementation(async () => {
      throw new Error("quota");
    });
    const result = await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: false });
    expect(result.status).toBe("planned");
    expect(fake.tables.trip_plan_items.filter((i) => i.kind === "visit")).toHaveLength(2);
  });

  it("never stores a time past 23:59, even with very long drives", async () => {
    const fake = seed();
    h.getLeg.mockResolvedValue({ distanceM: 1_500_000, durationS: 20 * 3600, roadNames: [], polyline: "p", isEstimate: false });
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: false });
    for (const row of fake.tables.trip_plan_items) {
      for (const t of [row.starts_at, row.ends_at]) if (t) expect(String(t) <= "23:59").toBe(true);
    }
  });

  it("saves the new plan before removing the old one", async () => {
    const fake = seed([{ id: "old", trip_id: "t1", group_id: "g1", kind: "visit" }]);
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true });
    const ops = fake.calls.filter((c) => c.table === "trip_plan_items" && (c.op === "insert" || c.op === "delete")).map((c) => c.op);
    expect(ops).toEqual(["insert", "delete"]);
  });

  it("fails the plan when the old items can't be removed", async () => {
    seed([{ id: "old", trip_id: "t1", group_id: "g1", kind: "visit" }], { failures: { "trip_plan_items:delete": "boom" } });
    await expect(planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true })).rejects.toThrow("boom");
  });

  it("keeps confirmed statuses, their notes and chosen hotels when replacing", async () => {
    const fake = seed([
      { id: "v-old", trip_id: "t1", group_id: "g1", kind: "visit", day: "2027-07-06", company_id: "a", status: "confirmed", status_note: "João on WhatsApp" },
      { id: "h-old", trip_id: "t1", group_id: "g1", kind: "overnight", day: "2027-07-06", place_id: "hotel-1", title: "Overnight · Hotel Guaxupé" },
    ]);
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
    const rows = fake.tables.trip_plan_items;
    expect(rows.find((r) => r.kind === "visit" && r.company_id === "a")).toMatchObject({ status: "confirmed", status_note: "João on WhatsApp" });
    expect(rows.find((r) => r.kind === "visit" && r.company_id === "b")).toMatchObject({ status: "proposed" });
    expect(rows.find((r) => r.id === "h-old")).toBeDefined();
    expect(rows.filter((r) => r.kind === "overnight" && r.day === "2027-07-06")).toHaveLength(1);
    // The day's last drive goes to the kept hotel, so the drives are rebuilt around it.
    expect(h.replanGroup).toHaveBeenCalledWith("t1", "g1");
  });

  it("keeps a night at a farm house when replacing", async () => {
    const fake = seed([
      { id: "f-old", trip_id: "t1", group_id: "g1", kind: "overnight", day: "2027-07-06", company_id: "a", title: "Overnight · A (farm house)" },
    ]);
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
    const nights = fake.tables.trip_plan_items.filter((r) => r.kind === "overnight" && r.day === "2027-07-06");
    expect(nights.map((r) => r.id)).toEqual(["f-old"]);
  });

  it("keeps the host per company when replacing, even while the visit is still proposed", async () => {
    const fake = seed([
      { id: "v-old", trip_id: "t1", group_id: "g1", kind: "visit", day: "2027-07-06", company_id: "a", status: "proposed", host_contact_id: "h1" },
    ]);
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
    const rows = fake.tables.trip_plan_items;
    expect(rows.find((r) => r.kind === "visit" && r.company_id === "a")).toMatchObject({ status: "proposed", host_contact_id: "h1" });
    expect(rows.find((r) => r.kind === "visit" && r.company_id === "b")?.host_contact_id ?? null).toBeNull();
  });

  it("keeps a company's programme when replacing", async () => {
    const programme = [{ at: 0, label: "Cupping", person: "Ana" }];
    const fake = seed([
      { id: "v-old", trip_id: "t1", group_id: "g1", kind: "visit", day: "2027-07-06", company_id: "a", status: "proposed", programme },
    ]);
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
    const rows = fake.tables.trip_plan_items;
    expect(rows.find((r) => r.kind === "visit" && r.company_id === "a")).toMatchObject({ programme });
    expect(rows.find((r) => r.kind === "visit" && r.company_id === "b")?.programme ?? null).toBeNull();
  });

  const pickup = { id: "start-1", trip_id: "t1", group_id: "g1", kind: "start", day: "2027-07-07", starts_at: "06:00", ends_at: "06:15", title: "Pick up · Tivoli", lat: -22.9, lng: -47.0 };

  it("keeps a pickup and plans from it", async () => {
    const fake = seed([pickup, { id: "old", trip_id: "t1", group_id: "g1", kind: "visit", day: "2027-07-06" }]);
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true });
    const rows = fake.tables.trip_plan_items;
    expect(rows.find((r) => r.id === "start-1")).toBeDefined();
    expect(rows.find((r) => r.id === "old")).toBeUndefined();
    const planned = rows.filter((r) => r.id !== "start-1" && r.kind !== "start");
    expect(planned.some((r) => r.day === "2027-07-06")).toBe(false);
    const firstVisit = planned.filter((r) => r.kind === "visit" && r.day === "2027-07-07").sort((x, y) => String(x.starts_at).localeCompare(String(y.starts_at)))[0];
    expect(firstVisit).toBeDefined();
    expect(String(firstVisit.starts_at) > "06:15").toBe(true);
  });

  const flight = { id: "fl1", trip_id: "t1", group_id: "g1", kind: "flight", day: "2027-07-07", end_day: "2027-07-07", starts_at: "10:00", ends_at: "12:00", title: "Flight GRU → CNF", lat: -23.4, lng: -46.5, to_place: { label: "CNF", lat: -19.6, lng: -43.9 } };
  const ev = { id: "ev1", trip_id: "t1", group_id: "g1", kind: "event", day: "2027-07-07", starts_at: "09:00", ends_at: "17:00", title: "Cup of Excellence", lat: -21.3, lng: -46.7 };

  it("keeps flights, trains and events when it replaces the plan", async () => {
    const train = { ...flight, id: "tr1", kind: "train", day: "2027-07-08", end_day: "2027-07-08" };
    const fake = seed([flight, train, ev, { id: "old", trip_id: "t1", group_id: "g1", kind: "visit", day: "2027-07-06" }]);
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true });
    const ids = fake.tables.trip_plan_items.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(["fl1", "tr1", "ev1"]));
    expect(ids).not.toContain("old");
  });

  it("leaves days with a flight or event alone and says so", async () => {
    const fake = seed([flight]);
    const result = await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true });
    expect(result.skippedDays).toEqual(["2027-07-07"]);
    const planned = fake.tables.trip_plan_items.filter((r) => r.id !== "fl1");
    expect(planned.some((r) => r.day === "2027-07-07")).toBe(false);
    expect(planned.some((r) => r.kind === "visit")).toBe(true);
  });

  describe("what is already on a flight or event day", () => {
    const onFlightDay = (over: Record<string, unknown>) => ({ trip_id: "t1", group_id: "g1", day: "2027-07-07", ...over });
    const checkIn = onFlightDay({ id: "d7", kind: "drive", starts_at: "07:50", ends_at: "08:30", title: "Depart for GRU (check-in)" });
    const meal = onFlightDay({ id: "m7", kind: "meal", starts_at: "13:00", ends_at: "14:00", title: "Lunch", lat: -19.9, lng: -43.9 });
    const meeting = onFlightDay({ id: "v7", kind: "visit", company_id: "z", starts_at: "15:00", ends_at: "17:00", title: "Meeting", lat: -19.9, lng: -43.9, status: "confirmed" });
    const night = onFlightDay({ id: "n7", kind: "overnight", title: "Overnight" });

    it("keeps every row on a skipped day when it replaces the plan", async () => {
      const fake = seed([flight, checkIn, meal, meeting, night, { id: "old", trip_id: "t1", group_id: "g1", kind: "visit", day: "2027-07-06" }]);
      const result = await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true });
      expect(result.skippedDays).toEqual(["2027-07-07"]);
      const ids = fake.tables.trip_plan_items.map((r) => r.id);
      expect(ids).toEqual(expect.arrayContaining(["fl1", "d7", "m7", "v7", "n7"]));
      expect(ids).not.toContain("old");
      expect(fake.tables.trip_plan_items.find((r) => r.id === "v7")).toEqual(meeting);
    });

    it("rebuilds the drives when a day was skipped, even with no pickup, stop or drop-off", async () => {
      seed([flight]);
      await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true });
      expect(h.replanGroup).toHaveBeenCalledTimes(1);
      expect(h.replanGroup).toHaveBeenCalledWith("t1", "g1");
    });

    it("doesn't plan a company again that already has a visit kept on a skipped day", async () => {
      const kept = { ...meeting, id: "va", company_id: "a" };
      const fake = seed([flight, kept]);
      const result = await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
      const visits = fake.tables.trip_plan_items.filter((r) => r.kind === "visit");
      expect(visits.filter((v) => v.company_id === "a").map((v) => v.id)).toEqual(["va"]);
      expect(visits.some((v) => v.company_id === "b")).toBe(true);
      expect(result.unscheduled).toEqual([]);
    });
  });

  it("plans nothing and lists every company when all days are taken", async () => {
    const days = ["2027-07-06", "2027-07-07", "2027-07-08"].map((d, i) => ({ ...ev, id: `e${i}`, day: d }));
    const fake = seed(days);
    const result = await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
    expect(result.status).toBe("planned");
    expect(result.skippedDays).toEqual(["2027-07-06", "2027-07-07", "2027-07-08"]);
    expect(result.unscheduled.map((u) => u.companyId).sort()).toEqual(["a", "b"]);
    expect(fake.tables.trip_plan_items.filter((r) => r.kind === "visit")).toHaveLength(0);
  });

  it("plans around a taken middle day, leaving its event as it is", async () => {
    const mid = { ...ev, id: "mid", day: "2027-07-07" };
    const fake = seed([mid]);
    const result = await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
    expect(result.skippedDays).toEqual(["2027-07-07"]);
    const planned = fake.tables.trip_plan_items.filter((r) => r.id !== "mid");
    expect(planned.length).toBeGreaterThan(0);
    expect(planned.every((r) => r.day !== "2027-07-07")).toBe(true);
    expect(fake.tables.trip_plan_items.find((r) => r.id === "mid")).toEqual(mid);
  });

  it("drops the first-day start time when the first day is taken", async () => {
    const start = { id: "st", trip_id: "t1", group_id: "g1", kind: "start", day: "2027-07-06", starts_at: "14:45", ends_at: "15:00", title: "Pick up", lat: -22.9, lng: -47.0 };
    const fake = seed([start, { ...ev, id: "e6", day: "2027-07-06" }]);
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true });
    const first = fake.tables.trip_plan_items.filter((r) => r.kind === "drive" && r.day === "2027-07-07").sort((x, y) => String(x.starts_at).localeCompare(String(y.starts_at)))[0];
    expect(first).toBeDefined();
    expect(String(first.starts_at) < "10:00").toBe(true);
  });

  it("gives no home-by cutoff or drive home when the last day is taken", async () => {
    const finish = { id: "fin", trip_id: "t1", group_id: "g1", kind: "finish", day: "2027-07-08", starts_at: "08:00", ends_at: "08:15", title: "Drop off", lat: -23.5, lng: -46.6 };
    const fake = seed([finish, { ...ev, id: "e8", day: "2027-07-08" }]);
    const result = await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
    expect(result.unscheduled).toEqual([]);
    const planned = fake.tables.trip_plan_items.filter((r) => r.kind === "visit");
    expect(planned.length).toBe(2);
  });

  it("plans a trip with no legs exactly as before", async () => {
    seed();
    const result = await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: false });
    expect(result.skippedDays).toEqual([]);
  });

  it("rebuilds the drives through kept blocks", async () => {
    seed([pickup]);
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true });
    expect(h.replanGroup).toHaveBeenCalledTimes(1);
    expect(h.replanGroup).toHaveBeenCalledWith("t1", "g1");
  });

  it("does not rebuild drives when the group has no blocks", async () => {
    seed();
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: false });
    expect(h.replanGroup).not.toHaveBeenCalled();
  });

  describe("visit notes", () => {
    // A fresh list each time: the fake keeps the array it is given and adds to it.
    const oldVisits = () => [
      { id: "v-old", trip_id: "t1", group_id: "g1", kind: "visit", day: "2027-07-06", company_id: "a", starts_at: "09:00" },
      { id: "z-old", trip_id: "t1", group_id: "g1", kind: "visit", day: "2027-07-07", company_id: "z", starts_at: "10:00" },
    ];
    const newVisits = (fake: ReturnType<typeof seed>, companyId: string) =>
      fake.tables.trip_plan_items
        .filter((r) => r.kind === "visit" && r.company_id === companyId)
        .sort((x, y) => String(x.day).localeCompare(String(y.day)) || String(x.starts_at).localeCompare(String(y.starts_at)));

    it("moves a note to the new visit of its company when replacing", async () => {
      const fake = seed(oldVisits(), { notes: [note("n1", "v-old", "a")] });
      await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
      const [visit] = newVisits(fake, "a");
      expect(visit.id).not.toBe("v-old");
      expect(fake.tables.company_visit_notes[0].plan_item_id).toBe(visit.id);
    });

    it("moves it to the earliest new visit when the company is visited twice", async () => {
      // The same company twice in the new plan (the fake lets one id have two rows).
      const fake = seed(oldVisits(), { notes: [note("n1", "v-old", "a")], companies: [companyRow("a", "Cooxupé", "Guaxupé")] });
      await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true });
      const visits = newVisits(fake, "a");
      expect(visits).toHaveLength(2);
      expect(fake.tables.company_visit_notes[0].plan_item_id).toBe(visits[0].id);
    });

    it("keeps a note whose company is no longer planned, with no visit and every other field as it was", async () => {
      const kept = note("n2", "z-old", "z");
      const fake = seed(oldVisits(), { notes: [{ ...kept }] });
      await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
      expect(fake.tables.company_visit_notes).toEqual([{ ...kept, plan_item_id: null }]);
    });

    it("moves the notes before the old visits are deleted, and leaves notes on other visits alone", async () => {
      const elsewhere = note("n3", "other-group-visit", "a");
      const fake = seed(oldVisits(), { notes: [note("n1", "v-old", "a"), { ...elsewhere }] });
      await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: true });
      const at = (table: string, op: string) => fake.calls.findIndex((c) => c.table === table && c.op === op);
      expect(at("company_visit_notes", "update")).toBeGreaterThan(-1);
      expect(at("company_visit_notes", "update")).toBeLessThan(at("trip_plan_items", "delete"));
      expect(fake.tables.company_visit_notes.find((n) => n.id === "n3")).toEqual(elsewhere);
    });

    it("doesn't touch notes on a first plan", async () => {
      const fake = seed();
      await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: false });
      expect(fake.calls.some((c) => c.table === "company_visit_notes")).toBe(false);
    });

    it("fails the plan, changing nothing, when the notes can't be read", async () => {
      const fake = seed(oldVisits(), { notes: [note("n1", "v-old", "a")], failures: { "company_visit_notes:select": "boom" } });
      await expect(planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true })).rejects.toThrow("boom");
      expect(fake.tables.trip_plan_items.map((r) => r.id)).toEqual(["v-old", "z-old"]);
      expect(fake.tables.company_visit_notes[0].plan_item_id).toBe("v-old");
    });

    it("fails the plan and keeps the old visits when a note can't be moved", async () => {
      const fake = seed(oldVisits(), { notes: [note("n1", "v-old", "a")], failures: { "company_visit_notes:update": "boom" } });
      await expect(planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a"], replace: true })).rejects.toThrow("boom");
      expect(fake.tables.trip_plan_items.some((r) => r.id === "v-old")).toBe(true);
      expect(fake.calls.some((c) => c.table === "trip_plan_items" && c.op === "delete")).toBe(false);
      expect(fake.tables.company_visit_notes[0].plan_item_id).toBe("v-old");
    });
  });

  it("drives carry the sort convention", async () => {
    const fake = seed();
    await planTrip({ tripId: "t1", groupId: "g1", companyIds: ["a", "b"], replace: false });
    const day = fake.tables.trip_plan_items.filter((r) => r.day === "2027-07-06");
    let blocks = 0;
    const sorts: number[] = [];
    for (const r of day) {
      if (r.kind === "drive") {
        expect(r.sort).toBe(blocks);
        sorts.push(r.sort as number);
      } else if (r.kind === "visit" || r.kind === "meal") blocks++;
    }
    expect(sorts[0]).toBe(0);
    expect(Math.max(...sorts)).toBeGreaterThan(0);
  });
});
