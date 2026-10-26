import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/lib/auth/viewer", () => ({
  requireStaff: async () => ({ kind: "staff", profileId: "u1", name: "Daniel", email: "daniel@wolthers.com" }),
}));

import { createTripAction } from "./actions";

const input = {
  title: "Joh Joh origin trip",
  clientIds: ["c1"],
  staffIds: [],
  travellers: [{ name: "Roger", email: "roger@johjoh.com", companyId: "c1" }],
  startDate: "2027-07-06",
  endDate: "2027-07-09",
  startPlace: { label: "Santos", lat: -23.96, lng: -46.33 },
  endPlace: null,
};

const tables = () => ({
  users: [{ id: "legacy-1", email: "daniel@wolthers.com" }],
  companies: [{ id: "c1", name: "Joh Joh" }],
  trips: [],
  trip_key_aliases: [],
  trip_clients: [],
  trip_groups: [],
  trip_people: [],
});

describe("createTripAction", () => {
  it("creates the trip with its group, client and people, then opens the calendar", async () => {
    const fake = fakeAdmin(tables());
    h.admin = fake.client;
    await expect(createTripAction(input)).rejects.toThrow("REDIRECT /trips/JOH-JUL27/calendar");
    expect(fake.tables.trip_groups).toHaveLength(1);
    expect(fake.tables.trip_people.map((p) => p.role)).toEqual(["staff", "traveller"]);
  });

  it("reports a failed follow-up insert and removes the half-made trip", async () => {
    const fake = fakeAdmin(tables(), {}, { "trip_groups:insert": "violates check constraint" });
    h.admin = fake.client;
    const result = await createTripAction(input);
    expect(result).toEqual({ ok: false, errors: { form: expect.stringContaining("violates check constraint") } });
    expect(fake.tables.trips).toHaveLength(0);
  });
});
