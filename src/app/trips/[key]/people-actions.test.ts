import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, staff: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/viewer", () => ({
  requireStaff: async () => {
    if (!h.staff) throw new Error("STAFF_ONLY");
    return { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" };
  },
}));

import { addTripPersonAction, removeTripPersonAction, updateTripPersonAction } from "./people-actions";

function seed(people: Record<string, unknown>[] = []) {
  const fake = fakeAdmin({
    trips: [
      { id: "t1", access_code: "K" },
      { id: "t2", access_code: "OTHER" },
    ],
    trip_clients: [{ trip_id: "t1", company_id: "c1" }],
    contacts: [
      { id: "ct1", name: "Anna", email: "anna@client.com", company_id: "c1" },
      { id: "ct2", name: "Bo", email: null, company_id: "c1" },
    ],
    trip_people: [{ id: "staff1", trip_id: "t1", role: "staff", user_profile_id: "u1", sort: 0 }, ...people],
  });
  h.admin = fake.client;
  return fake;
}

const guest = (id: string, over: Record<string, unknown> = {}) => ({
  id, trip_id: "t1", role: "traveller", contact_id: null, user_profile_id: null, guest_name: "Guest", guest_email: "g@x.com", sort: 1, ...over,
});

describe("addTripPersonAction", () => {
  beforeEach(() => {
    h.staff = true;
  });

  it("adds a sys contact as a traveller, with their company, after everyone else", async () => {
    const fake = seed([guest("p1", { sort: 4 })]);
    expect(await addTripPersonAction("K", { role: "traveller", contactId: "ct1" })).toEqual({ ok: true });
    expect(fake.tables.trip_people.at(-1)).toMatchObject({ trip_id: "t1", role: "traveller", contact_id: "ct1", company_id: "c1", sort: 5 });
  });

  it("adds someone typed in as copied, with the trip's client as their company", async () => {
    const fake = seed();
    expect(await addTripPersonAction("K", { role: "copied", name: "  Carla ", email: " carla@client.com " })).toEqual({ ok: true });
    expect(fake.tables.trip_people.at(-1)).toMatchObject({ role: "copied", guest_name: "Carla", guest_email: "carla@client.com", company_id: "c1" });
  });

  it("lets a traveller come without an email, but not someone copied", async () => {
    const fake = seed();
    expect((await addTripPersonAction("K", { role: "traveller", name: "Dan", email: "" })).ok).toBe(true);
    expect(fake.tables.trip_people.at(-1)).toMatchObject({ guest_name: "Dan", guest_email: null });
    expect(await addTripPersonAction("K", { role: "copied", name: "Eve" })).toEqual({
      ok: false,
      error: "Someone copied needs an email address, or there's nothing to send them.",
    });
    expect((await addTripPersonAction("K", { role: "copied", contactId: "ct2" })).ok).toBe(false);
  });

  it("refuses a bad email, a missing name, an unknown role and a contact already on the trip", async () => {
    const fake = seed([guest("p1", { contact_id: "ct1", guest_name: null, guest_email: null })]);
    expect(await addTripPersonAction("K", { role: "traveller", name: "Fay", email: "fay@" })).toEqual({ ok: false, error: "That email address doesn't look right." });
    expect(await addTripPersonAction("K", { role: "traveller", name: "  " })).toEqual({ ok: false, error: "Give the person a name." });
    expect((await addTripPersonAction("K", { role: "staff" as never, name: "Gil" })).ok).toBe(false);
    expect(await addTripPersonAction("K", { role: "copied", contactId: "ct1" })).toEqual({ ok: false, error: "They're already on this trip." });
    expect(fake.tables.trip_people).toHaveLength(2);
  });

  it("is staff only", async () => {
    h.staff = false;
    const fake = seed();
    expect((await addTripPersonAction("K", { role: "traveller", name: "Hal" })).ok).toBe(false);
    expect(fake.tables.trip_people).toHaveLength(1);
  });
});

describe("updateTripPersonAction", () => {
  beforeEach(() => {
    h.staff = true;
  });

  it("moves a traveller to copied and back", async () => {
    const fake = seed([guest("p1")]);
    expect(await updateTripPersonAction("K", "p1", { role: "copied" })).toEqual({ ok: true });
    expect(fake.tables.trip_people[1].role).toBe("copied");
    expect(await updateTripPersonAction("K", "p1", { role: "traveller" })).toEqual({ ok: true });
    expect(fake.tables.trip_people[1].role).toBe("traveller");
  });

  it("corrects a typed-in name and email, and clears an email", async () => {
    const fake = seed([guest("p1")]);
    expect(await updateTripPersonAction("K", "p1", { name: "Ivo Lang", email: "ivo@client.com" })).toEqual({ ok: true });
    expect(fake.tables.trip_people[1]).toMatchObject({ guest_name: "Ivo Lang", guest_email: "ivo@client.com" });
    expect(await updateTripPersonAction("K", "p1", { email: "" })).toEqual({ ok: true });
    expect(fake.tables.trip_people[1].guest_email).toBeNull();
  });

  it("won't copy someone with no email, nor clear the email of someone copied", async () => {
    const fake = seed([guest("p1", { guest_email: null }), guest("p2", { role: "copied" }), guest("p3", { contact_id: "ct2", guest_name: null, guest_email: null })]);
    expect((await updateTripPersonAction("K", "p1", { role: "copied" })).ok).toBe(false);
    expect((await updateTripPersonAction("K", "p2", { email: "" })).ok).toBe(false);
    expect((await updateTripPersonAction("K", "p3", { role: "copied" })).ok).toBe(false);
    expect(fake.tables.trip_people.map((p) => p.role)).toEqual(["staff", "traveller", "copied", "traveller"]);
    expect(fake.tables.trip_people[2].guest_email).toBe("g@x.com");
  });

  it("leaves the name and email of someone from sys to sys", async () => {
    const fake = seed([guest("p1", { contact_id: "ct1", guest_name: null, guest_email: null })]);
    expect(await updateTripPersonAction("K", "p1", { name: "Other" })).toEqual({ ok: false, error: "Their name and email come from sys. Change them there." });
    expect(await updateTripPersonAction("K", "p1", { role: "copied" })).toEqual({ ok: true });
    expect(fake.tables.trip_people[1]).toMatchObject({ role: "copied", guest_name: null });
  });

  it("doesn't touch staff or another trip's people", async () => {
    const fake = seed([guest("p9", { trip_id: "t2" })]);
    expect(await updateTripPersonAction("K", "staff1", { role: "copied" })).toEqual({ ok: false, error: "That person is no longer on the trip. Reload the page." });
    expect((await updateTripPersonAction("K", "p9", { name: "X" })).ok).toBe(false);
    expect(fake.tables.trip_people[0].role).toBe("staff");
    expect(fake.tables.trip_people[1].guest_name).toBe("Guest");
  });
});

describe("removeTripPersonAction", () => {
  beforeEach(() => {
    h.staff = true;
  });

  it("takes a traveller or someone copied off the trip", async () => {
    const fake = seed([guest("p1"), guest("p2", { role: "copied" })]);
    expect(await removeTripPersonAction("K", "p1")).toEqual({ ok: true });
    expect(await removeTripPersonAction("K", "p2")).toEqual({ ok: true });
    expect(fake.tables.trip_people.map((p) => p.id)).toEqual(["staff1"]);
  });

  it("doesn't remove staff, another trip's people, or anything for non-staff", async () => {
    const fake = seed([guest("p1"), guest("p9", { trip_id: "t2" })]);
    expect((await removeTripPersonAction("K", "staff1")).ok).toBe(false);
    expect((await removeTripPersonAction("K", "p9")).ok).toBe(false);
    h.staff = false;
    expect((await removeTripPersonAction("K", "p1")).ok).toBe(false);
    expect(fake.tables.trip_people).toHaveLength(3);
  });
});
