import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/routing/legs", () => ({
  getLeg: async () => ({ distanceM: 100_000, durationS: 3600, roadNames: [], polyline: "p", isEstimate: false }),
}));

import { replanDay } from "./replan";

const row = (p: Record<string, unknown>) => ({
  trip_id: "t1", group_id: "g1", subtitle: null, company_id: null, place_name: null, place_id: null, location_precision: null,
  status: null, status_note: null, notes: null, distance_m: null, duration_s: null, road_names: [], polyline: null,
  is_estimate: false, sort: 0, ...p,
});

describe("replanDay", () => {
  it("keeps the drive home on a trip that finishes before its last date", async () => {
    const fake = fakeAdmin({
      trips: [{ id: "t1", access_code: "K", title: "T", trip_type: "in_land", start_date: "2027-07-06", end_date: "2027-07-09",
        stage: "draft", start_place: { label: "Santos", lat: -23.96, lng: -46.33 }, end_place: null }],
      trip_clients: [], trip_people: [], trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }],
      trip_plan_items: [
        row({ id: "v1", day: "2027-07-07", kind: "visit", starts_at: "09:00", ends_at: "11:00", title: "Exporter", town: "Varginha", lat: -21.5, lng: -45.4 }),
        row({ id: "d-home", day: "2027-07-07", kind: "drive", starts_at: "11:00", ends_at: "16:00", title: "Depart for Santos" }),
      ],
    });
    h.admin = fake.client;
    await replanDay("t1", "g1", "2027-07-07");
    const drives = fake.tables.trip_plan_items.filter((r) => r.kind === "drive");
    expect(drives.map((d) => d.title)).toContain("Depart for Santos");
  });

  it("departs from the trip's start on a Monday that isn't the first date", async () => {
    const fake = fakeAdmin({
      trips: [{ id: "t1", access_code: "K", title: "T", trip_type: "in_land", start_date: "2026-12-13", end_date: "2026-12-18",
        stage: "draft", start_place: { label: "Guarulhos", lat: -23.43, lng: -46.47, town: "Guarulhos" }, end_place: null }],
      trip_clients: [], trip_people: [], trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }],
      trip_plan_items: [
        row({ id: "v1", day: "2026-12-14", kind: "visit", starts_at: "09:00", ends_at: "11:00", title: "Cooxupé", town: "Guaxupé", lat: -21.3, lng: -46.7 }),
        row({ id: "v2", day: "2026-12-15", kind: "visit", starts_at: "09:00", ends_at: "11:00", title: "Later", town: "Guaxupé", lat: -21.3, lng: -46.7 }),
      ],
    });
    h.admin = fake.client;
    await replanDay("t1", "g1", "2026-12-14");
    const drives = fake.tables.trip_plan_items.filter((r) => r.kind === "drive");
    expect(drives.map((d) => d.title)).toContain("Depart Guarulhos");
  });
});
