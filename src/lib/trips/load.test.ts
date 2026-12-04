import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { loadTripView } from "./load";

function seed() {
  h.admin = fakeAdmin({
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
  }).client;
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
});
