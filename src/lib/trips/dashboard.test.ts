import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { loadDashboard } from "./dashboard";

type Row = Record<string, unknown>;

const trip = (id: string, code: string): Row => ({
  id, access_code: code, title: `Trip ${code}`, start_date: "2026-12-13", end_date: "2026-12-18", stage: "sent",
  start_place: { label: "Santos", lat: -23.96, lng: -46.33 },
});

const item = (tripId: string, kind: string, n = 0): Row => ({
  id: `${tripId}-${kind}-${n}`, trip_id: tripId, kind, day: "2026-12-13", town: "Guaxupé", lat: -21.3, lng: -46.7,
  distance_m: kind === "drive" ? 1000 : null, status: kind === "visit" ? "proposed" : null, title: `${kind} ${n}`,
});

function seed(tables: Record<string, Row[]>, failures: Record<string, string> = {}) {
  h.admin = fakeAdmin(
    { trips: [trip("t1", "JOH-DEC26")], trip_clients: [], trip_people: [], trip_plan_items: [], trip_comments: [], ...tables },
    {},
    failures,
  ).client;
}

describe("loadDashboard", () => {
  it("shows clients by their trade name", async () => {
    seed({
      trip_clients: [
        { trip_id: "t1", company_id: "c1", companies: { name: "Swiss Coffee Company Ltda", fantasy_name: "Swiss Coffee Co." } },
        { trip_id: "t1", company_id: "c2", companies: { name: "Joh Joh Kaffee GmbH", fantasy_name: "" } },
      ],
    });
    const [t] = await loadDashboard();
    expect(t.clients).toEqual(["Swiss Coffee Co.", "Joh Joh Kaffee GmbH"]);
    expect(t).toMatchObject({ key: "JOH-DEC26", startDate: "2026-12-13", stage: "sent", startPlace: { label: "Santos" } });
  });

  it("splits people into staff and guests", async () => {
    seed({
      trip_people: [
        { id: "p1", trip_id: "t1", role: "staff", sort: 0, guest_name: null, user_profiles: { full_name: "Daniel Wolthers" }, contacts: null },
        { id: "p3", trip_id: "t1", role: "traveller", sort: 2, guest_name: "Kate", user_profiles: null, contacts: null },
        { id: "p2", trip_id: "t1", role: "traveller", sort: 1, guest_name: null, user_profiles: null, contacts: { name: "Roger Brown" } },
      ],
    });
    const [t] = await loadDashboard();
    expect(t.staff).toEqual(["Daniel Wolthers"]);
    expect(t.guests).toEqual(["Roger Brown", "Kate"]);
  });

  it("reads every plan item past the 1,000-row cap", async () => {
    seed({ trip_plan_items: Array.from({ length: 1205 }, (_, n) => item("t1", "visit", n)) });
    const [t] = await loadDashboard();
    expect(t.items).toHaveLength(1205);
  });

  it("keeps only visits, drives and overnights", async () => {
    seed({ trip_plan_items: [item("t1", "visit"), item("t1", "drive"), item("t1", "overnight"), item("t1", "meal")] });
    const [t] = await loadDashboard();
    expect(t.items.map((i) => i.kind).sort()).toEqual(["drive", "overnight", "visit"]);
    expect(t.items.find((i) => i.kind === "drive")).toMatchObject({ distanceM: 1000, town: "Guaxupé", lat: -21.3 });
  });

  it("carries the visited company's trade and legal names for search", async () => {
    const visit = { ...item("t1", "visit"), title: "Coop. Regional de Cafeicultores em Guaxupé Ltda",
      companies: { name: "Coop. Regional de Cafeicultores em Guaxupé Ltda", fantasy_name: "Cooxupé" } };
    seed({ trip_plan_items: [visit, item("t1", "drive")] });
    const [t] = await loadDashboard();
    expect(t.items.find((i) => i.kind === "visit")?.hosts).toEqual(["Cooxupé", "Coop. Regional de Cafeicultores em Guaxupé Ltda"]);
    expect(t.items.find((i) => i.kind === "drive")?.hosts).toEqual([]);
  });

  it("counts comments per trip", async () => {
    seed({
      trips: [trip("t1", "JOH-DEC26"), trip("t2", "NRD-JAN27")],
      trip_comments: [{ id: "c1", trip_id: "t1" }, { id: "c2", trip_id: "t1" }, { id: "c3", trip_id: "t1" }],
    });
    const trips = await loadDashboard();
    expect(trips.find((t) => t.key === "JOH-DEC26")?.comments).toBe(3);
    expect(trips.find((t) => t.key === "NRD-JAN27")?.comments).toBe(0);
  });

  it("loads only the given trips", async () => {
    seed({
      trips: [trip("t1", "JOH-DEC26"), trip("t2", "NRD-JAN27")],
      trip_clients: [
        { trip_id: "t1", company_id: "c1", companies: { name: "Joh Joh" } },
        { trip_id: "t2", company_id: "c2", companies: { name: "Nordic" } },
      ],
      trip_people: [
        { id: "p1", trip_id: "t1", role: "traveller", sort: 0, guest_name: "Kate", user_profiles: null, contacts: null },
        { id: "p2", trip_id: "t2", role: "traveller", sort: 0, guest_name: "Lars", user_profiles: null, contacts: null },
      ],
      trip_plan_items: [item("t1", "visit"), item("t2", "visit")],
      trip_comments: [{ id: "c1", trip_id: "t1" }, { id: "c2", trip_id: "t2" }],
    });
    const trips = await loadDashboard(["t1"]);
    expect(trips.map((t) => t.key)).toEqual(["JOH-DEC26"]);
    expect(trips[0]).toMatchObject({ clients: ["Joh Joh"], guests: ["Kate"], comments: 1 });
    expect(trips[0].items).toHaveLength(1);
  });

  it("loads nothing for an empty list", async () => {
    const { client, calls } = fakeAdmin({ trips: [trip("t1", "JOH-DEC26")] }, {}, {});
    h.admin = client;
    expect(await loadDashboard([])).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("throws when a read fails", async () => {
    seed({}, { "trips:select": "boom" });
    await expect(loadDashboard()).rejects.toThrow();
  });
});
