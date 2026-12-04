import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({
  admin: null as unknown,
  locateCompany: vi.fn(),
  computeDurationMatrix: vi.fn(),
  getLeg: vi.fn(),
}));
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

function seed(existingItems: Record<string, unknown>[] = []) {
  const fake = fakeAdmin({
    trips: [{ id: "t1", start_date: "2027-07-06", end_date: "2027-07-08", start_place: { label: "Santos", lat: -23.96, lng: -46.33 }, end_place: null }],
    companies: [companyRow("a", "Cooxupé", "Guaxupé"), companyRow("b", "Exporter", "Varginha"), companyRow("c", "Lost Farm", "")],
    trip_plan_items: existingItems,
  });
  h.admin = fake.client;
  return fake;
}

describe("planTrip", () => {
  beforeEach(() => {
    h.locateCompany.mockReset();
    h.computeDurationMatrix.mockReset();
    h.getLeg.mockReset();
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
});
