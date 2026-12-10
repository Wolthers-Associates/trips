import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, tables: {} as Record<string, Record<string, unknown>[]> }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

vi.mock("@/lib/auth/client-access", () => ({ clientAccess: vi.fn() }));

import { clientAccess } from "@/lib/auth/client-access";
import { loadTripView } from "./load";

function seed() {
  const fake = fakeAdmin({
    trips: [
      {
        id: "t1", access_code: "JOH-JUL27", title: "Joh Joh origin trip", description: null, trip_type: "client_visit",
        start_date: "2027-07-06", end_date: "2027-07-09", stage: "sent",
        start_place: { label: "Santos", lat: -23.96, lng: -46.33 }, end_place: null,
        plan_updated_at: "2027-06-02T10:00:00Z", last_sent_at: "2027-06-01T10:00:00Z",
      },
    ],
    trip_clients: [{ trip_id: "t1", company_id: "c1", companies: { name: "Joh Joh" } }],
    trip_people: [
      { id: "p1", trip_id: "t1", role: "staff", sort: 0, guest_name: null, guest_email: null,
        user_profiles: { full_name: "Daniel Wolthers", email: "daniel@wolthers.com" }, contacts: null, companies: null },
      { id: "p2", trip_id: "t1", role: "traveller", sort: 1, guest_name: null, guest_email: null,
        user_profiles: null, contacts: { name: "Roger", email: "roger@johjoh.com" }, companies: { name: "Joh Joh" } },
    ],
    trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }],
    trip_plan_items: [
      {
        id: "i1", trip_id: "t1", group_id: "g1", day: "2027-07-06", kind: "visit", starts_at: "14:00:00", ends_at: "16:30:00",
        title: "Cooxupé", subtitle: null, company_id: "c9", place_name: null, place_id: null, town: "Guaxupé",
        lat: -21.3, lng: -46.7, location_precision: "address", status: "proposed", status_note: "ok on WhatsApp",
        notes: "call João", distance_m: null, duration_s: null, road_names: [], polyline: null, is_estimate: false, sort: 0,
      },
    ],
  });
  h.admin = fake.client;
  h.tables = fake.tables;
}

function seedLeg() {
  const fake = fakeAdmin({
    trips: [{ id: "t1", access_code: "K", title: "T", description: null, trip_type: "client_visit", start_date: "2026-09-14", end_date: "2026-09-16", stage: "draft", start_place: null, end_place: null, plan_updated_at: null, last_sent_at: null }],
    trip_clients: [], trip_people: [], trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }],
    trip_plan_items: [
      {
        id: "f1", trip_id: "t1", group_id: "g1", day: "2026-09-14", kind: "flight", starts_at: "21:40:00", ends_at: "13:05:00",
        title: "GRU to ZRH", subtitle: null, company_id: null, place_name: "GRU", place_id: null, town: "São Paulo",
        lat: -23.43, lng: -46.47, location_precision: "place", status: null, status_note: null, notes: null,
        distance_m: null, duration_s: null, road_names: [], polyline: null, is_estimate: false, sort: 0,
        to_place: { label: "ZRH", lat: 47.4582, lng: 8.5555 }, end_day: "2026-09-15", booking_ref: "LX 93", arrive_by: null,
      },
      {
        id: "w1", trip_id: "t1", group_id: "g1", day: "2026-09-15", kind: "drive", starts_at: "14:00:00", ends_at: "14:10:00",
        title: "Walk", subtitle: null, company_id: null, place_name: null, place_id: null, town: null,
        lat: null, lng: null, location_precision: null, status: null, status_note: null, notes: null,
        distance_m: null, duration_s: null, road_names: [], polyline: null, is_estimate: false, sort: 1,
        to_place: null, end_day: null, booking_ref: null, arrive_by: "walk",
      },
    ],
  });
  h.admin = fake.client;
  h.tables = fake.tables;
}

describe("loadTripView", () => {
  it("strips staff-only fields for a public viewer", async () => {
    seed();
    const trip = await loadTripView("t1", { kind: "public" });
    expect(trip.items[0].notes).toBeNull();
    expect(trip.items[0].statusNote).toBeNull();
    expect(trip.staff[0].email).toBeNull();
    expect(trip.travellers[0].email).toBeNull();
    expect(trip.staff[0].name).toBe("Daniel Wolthers");
    expect(trip.travellers[0]).toMatchObject({ name: "Roger", companyName: "Joh Joh" });
  });

  it("shows companies by their fantasy name, and keeps the stored title when the company is gone", async () => {
    h.admin = fakeAdmin({
      trips: [{ id: "t1", access_code: "K", title: "T", description: null, trip_type: "client_visit", start_date: "2027-07-06", end_date: "2027-07-09", stage: "draft", start_place: null, end_place: null, plan_updated_at: null, last_sent_at: null }],
      trip_clients: [{ trip_id: "t1", company_id: "k", companies: { name: "Goodme Coffee Ltd", fantasy_name: "Goodme" } }],
      trip_people: [
        { id: "p2", trip_id: "t1", role: "traveller", sort: 1, guest_name: "Roger", guest_email: null, user_profiles: null, contacts: null, companies: { name: "Goodme Coffee Ltd", fantasy_name: "Goodme" } },
      ],
      trip_groups: [],
      trip_plan_items: [
        { id: "i1", trip_id: "t1", group_id: null, day: "2027-07-06", kind: "visit", starts_at: "09:00:00", ends_at: "10:00:00", title: "Cooperativa Agropecuária de Carmo do Paranaíba", company_id: "c1", companies: { name: "Cooperativa Agropecuária de Carmo do Paranaíba", fantasy_name: "CARPEC" }, sort: 0 },
        { id: "i2", trip_id: "t1", group_id: null, day: "2027-07-06", kind: "visit", starts_at: "11:00:00", ends_at: "12:00:00", title: "Old Farm", company_id: null, companies: null, sort: 1 },
        { id: "i3", trip_id: "t1", group_id: null, day: "2027-07-06", kind: "visit", starts_at: "13:00:00", ends_at: "14:00:00", title: "Blank Ltda", company_id: "c3", companies: { name: "Blank Ltda", fantasy_name: "  " }, sort: 2 },
      ],
    }).client;
    const trip = await loadTripView("t1", { kind: "public" });
    expect(trip.items.find((i) => i.companyId === "c1")!.title).toBe("CARPEC");
    expect(trip.items.find((i) => i.companyId === null)!.title).toBe("Old Farm");
    expect(trip.items.find((i) => i.companyId === "c3")!.title).toBe("Blank Ltda");
    expect(trip.clients[0].name).toBe("Goodme");
    expect(trip.travellers[0].companyName).toBe("Goodme");
  });

  it("a signed-in client gets no staff-only fields", async () => {
    seed();
    const trip = await loadTripView("t1", { kind: "client", userId: "u", email: "thomas@johjoh.com" });
    expect(trip.items[0].notes).toBeNull();
    expect(trip.items[0].statusNote).toBeNull();
    expect(trip.staff[0].email).toBeNull();
    expect(trip.travellers[0].email).toBeNull();
  });

  it("keeps staff-only fields for staff and converts times", async () => {
    seed();
    const trip = await loadTripView("t1", { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" });
    expect(trip.items[0]).toMatchObject({ notes: "call João", statusNote: "ok on WhatsApp", startMin: 840, endMin: 990 });
    expect(trip.items[0].place).toMatchObject({ label: "Guaxupé", town: "Guaxupé", lat: -21.3 });
    expect(trip.staff[0].email).toBe("daniel@wolthers.com");
    expect(trip.key).toBe("JOH-JUL27");
    expect(trip.changedSinceSent).toBe(true);
    expect(trip.clients).toEqual([{ id: "c1", name: "Joh Joh" }]);
  });

  it("shows a host's name to everyone, but the role and contact id only to staff", async () => {
    seed();
    Object.assign(h.tables.trip_plan_items[0], { host_contact_id: "h", contacts: { name: "João Silva", role: "Quality" } });
    const staff = await loadTripView("t1", { kind: "staff", profileId: "u1", name: "D", email: "d@w.com" });
    expect(staff.items[0]).toMatchObject({ hostContactId: "h", hostName: "João Silva", hostRole: "Quality" });
    const pub = await loadTripView("t1", { kind: "public" });
    expect(pub.items[0]).toMatchObject({ hostContactId: null, hostName: "João Silva", hostRole: null });
    expect(Object.keys(pub.items[0]).join(" ")).not.toMatch(/email|phone/i);
  });

  it("reads to_place, end_day, arrive_by and the zones", async () => {
    seedLeg();
    const trip = await loadTripView("t1", { kind: "staff", profileId: "u", name: "D", email: "d@w.com" });
    const f = trip.items.find((i) => i.kind === "flight")!;
    expect(f).toMatchObject({ endDay: "2026-09-15", arriveBy: null, zone: "America/Sao_Paulo", toZone: "Europe/Zurich" });
    expect(f.toPlace).toMatchObject({ label: "ZRH", lat: 47.4582, lng: 8.5555 });
    const w = trip.items.find((i) => i.kind === "drive")!;
    expect(w.arriveBy).toBe("walk");
  });

  it("hides booking_ref from a public viewer but not from staff", async () => {
    seedLeg();
    const ref = async (v: Parameters<typeof loadTripView>[1]) => (await loadTripView("t1", v)).items.find((i) => i.kind === "flight")!.bookingRef;
    expect(await ref({ kind: "public" })).toBeNull();
    expect(await ref({ kind: "staff", profileId: "u", name: "D", email: "d@w.com" })).toBe("LX 93");
  });

  it("shows booking_ref to a client on the trip, not to a client who is not", async () => {
    seedLeg();
    const client = { kind: "client" as const, userId: "u2", email: "c@x.com" };
    const ref = async () => (await loadTripView("t1", client)).items.find((i) => i.kind === "flight")!.bookingRef;
    vi.mocked(clientAccess).mockResolvedValue({ tripIds: ["t1"], companyIds: [], name: "C" });
    expect(await ref()).toBe("LX 93");
    vi.mocked(clientAccess).mockResolvedValue({ tripIds: ["t2"], companyIds: [], name: "C" });
    expect(await ref()).toBeNull();
    vi.mocked(clientAccess).mockResolvedValue(null);
    expect(await ref()).toBeNull();
  });

  it("shows a visit to our own office as confirmed, however it was saved", async () => {
    h.admin = fakeAdmin({
      trips: [{ id: "t1", access_code: "K", title: "T", description: null, trip_type: "client_visit", start_date: "2027-07-06", end_date: "2027-07-09", stage: "draft", start_place: null, end_place: null, plan_updated_at: null, last_sent_at: null }],
      trip_clients: [],
      trip_people: [],
      trip_groups: [],
      trip_plan_items: [
        { id: "w", trip_id: "t1", group_id: null, day: "2027-07-06", kind: "visit", starts_at: "10:00:00", ends_at: "12:00:00", title: "Wolthers", status: "proposed", company_id: "cw", companies: { name: "Wolthers & Associates Ltda", fantasy_name: "Wolthers" }, sort: 0 },
        { id: "f", trip_id: "t1", group_id: null, day: "2027-07-06", kind: "visit", starts_at: "14:00:00", ends_at: "16:00:00", title: "Farm", status: "proposed", company_id: "cf", companies: { name: "Fazenda Alpha", fantasy_name: null }, sort: 1 },
      ],
    }).client;
    const trip = await loadTripView("t1", { kind: "public" });
    expect(trip.items.find((i) => i.id === "w")).toMatchObject({ status: "confirmed", ours: true });
    expect(trip.items.find((i) => i.id === "f")).toMatchObject({ status: "proposed", ours: false });
  });
});
