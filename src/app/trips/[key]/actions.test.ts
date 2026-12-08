import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, staff: true, replanDay: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/planner/replan", () => ({ replanDay: h.replanDay }));
vi.mock("@/lib/auth/viewer", () => ({
  getViewer: async () => (h.staff ? { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" } : { kind: "public" }),
  requireStaff: async () => {
    if (!h.staff) throw new Error("STAFF_ONLY");
    return { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" };
  },
}));

import { deleteTripAction, moveItemAction, setVisitProgrammeAction, setVisitTimesAction, renameTripAction, renameTripKeyAction, setVisitHostAction, addVisitHostAction, saveVisitAddressAction } from "./actions";
import type { AddressForm } from "@/lib/companies/address";

function seed(failures: Record<string, string> = {}) {
  const fake = fakeAdmin({
    trips: [
      { id: "t1", access_code: "JOH-JUL27", title: "Old", start_date: "2027-07-06", end_date: "2027-07-09" },
      { id: "t2", access_code: "SCTA-2025", start_date: "2025-09-29", end_date: "2025-10-03" },
    ],
    trip_key_aliases: [],
    expenses: [],
    trip_driver_costs: [],
    ai_itinerary_suggestions: [
      { id: "s1", trip_id: "t1" },
      { id: "s2", trip_id: "t2" },
    ],
    trip_drafts: [
      { id: "d1", trip_id: "t1" },
      { id: "d2", trip_id: "t2" },
    ],
    trip_plan_items: [{ id: "i1", trip_id: "t1", group_id: "g1", day: "2027-07-07", kind: "visit", starts_at: "13:30:00", ends_at: "16:30:00" }],
  }, {}, failures);
  h.admin = fake.client;
  return fake;
}

describe("calendar actions", () => {
  beforeEach(() => {
    h.staff = true;
    h.replanDay.mockReset();
    revalidatePath.mockReset();
  });

  it("moves a visit, keeping its length and snapping to 15 minutes", async () => {
    const fake = seed();
    expect(await moveItemAction("i1", "2027-07-08", 607)).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ day: "2027-07-08", starts_at: "10:00", ends_at: "13:00" });
    // Both days, and each following day whose morning drive starts from them.
    expect([...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort()).toEqual(["2027-07-07", "2027-07-08", "2027-07-09"]);
  });

  it("sets a visit's times and replans that day and the next", async () => {
    // (see below for the programme)

    const fake = seed();
    expect(await setVisitTimesAction("i1", 600, 720)).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ day: "2027-07-07", starts_at: "10:00", ends_at: "12:00" });
    expect([...new Set(h.replanDay.mock.calls.map((c) => c[2]))].sort()).toEqual(["2027-07-07", "2027-07-08"]);
  });

  it("refuses times that end before they start, and rows that are not visits", async () => {
    const fake = seed();
    expect(await setVisitTimesAction("i1", 720, 600)).toEqual({ ok: false, error: "Ends before it starts." });
    expect(await setVisitTimesAction("i1", 600, 1500)).toEqual({ ok: false, error: "Ends before it starts." });
    expect(await setVisitTimesAction("i1", 600.5, 700)).toEqual({ ok: false, error: "Ends before it starts." });
    expect(await setVisitTimesAction("i1", 1439, 1440)).toEqual({ ok: false, error: "Ends before it starts." });
    fake.tables.trip_plan_items[0].kind = "drive";
    expect(await setVisitTimesAction("i1", 600, 720)).toEqual({ ok: false, error: "Only meetings have their times set here." });
    fake.tables.trip_plan_items[0].kind = "visit";
    fake.tables.trip_plan_items[0].end_day = "2027-07-08";
    expect(await setVisitTimesAction("i1", 600, 720)).toEqual({ ok: false, error: "Change this one's days and times in Edit." });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ starts_at: "13:30:00", ends_at: "16:30:00" });
  });

  it("setVisitTimesAction is staff only", async () => {
    seed();
    h.staff = false;
    expect(await setVisitTimesAction("i1", 600, 720)).toEqual({ ok: false, error: "Only signed-in Wolthers staff can change the plan." });
  });

  it("refuses a day outside the trip", async () => {
    seed();
    expect(await moveItemAction("i1", "2027-07-12", 600)).toEqual({ ok: false, error: "That day is outside the trip." });
  });

  it("is staff only", async () => {
    seed();
    h.staff = false;
    expect(await moveItemAction("i1", "2027-07-08", 600)).toEqual({ ok: false, error: "Only signed-in Wolthers staff can change the plan." });
  });

  it("renames a key and keeps the old one as an alias", async () => {
    const fake = seed();
    expect(await renameTripKeyAction("JOH-JUL27", "joh-2027")).toEqual({ ok: true, value: "JOH-2027" });
    expect(fake.tables.trips[0].access_code).toBe("JOH-2027");
    expect(fake.tables.trip_key_aliases).toEqual([expect.objectContaining({ key: "JOH-JUL27", trip_id: "t1" })]);
  });

  it("refuses a key another trip already uses", async () => {
    seed();
    expect(await renameTripKeyAction("JOH-JUL27", "SCTA-2025")).toEqual({ ok: false, error: "Another trip already uses that key." });
  });

  it("renames a trip and marks it changed", async () => {
    const fake = seed();
    expect(await renameTripAction("JOH-JUL27", "  New name  ")).toEqual({ ok: true });
    expect(fake.tables.trips[0].title).toBe("New name");
    expect(fake.tables.trips[0].plan_updated_at).toBeTruthy();
  });

  it("refuses an empty or too long name", async () => {
    const fake = seed();
    expect(await renameTripAction("JOH-JUL27", "   ")).toEqual({ ok: false, error: "Give the trip a name." });
    expect(await renameTripAction("JOH-JUL27", "x".repeat(121))).toEqual({ ok: false, error: "Keep the name under 120 characters." });
    expect(fake.tables.trips[0].title).toBe("Old");
  });

  it("rename is staff only", async () => {
    const fake = seed();
    h.staff = false;
    expect(await renameTripAction("JOH-JUL27", "New")).toEqual({ ok: false, error: "Only signed-in Wolthers staff can change the plan." });
    expect(fake.tables.trips[0].title).toBe("Old");
  });

  it("does not report success when the rename update fails", async () => {
    const fake = seed({ "trips:update": "boom" });
    const result = await renameTripAction("JOH-JUL27", "New name");
    expect(result.ok).toBe(false);
    expect(fake.tables.trips[0].title).toBe("Old");
    expect(fake.tables.trips[0].plan_updated_at).toBeUndefined();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses to delete through an alias or other-case key", async () => {
    const fake = seed();
    expect(await deleteTripAction("joh-jul27", "JOH-JUL27")).toEqual({ ok: false, error: "Type the trip key to confirm." });
    expect(fake.tables.trips.map((t) => t.id)).toContain("t1");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("renaming to the current name changes nothing", async () => {
    const fake = seed();
    expect(await renameTripAction("JOH-JUL27", "  Old ")).toEqual({ ok: true });
    expect(fake.tables.trips[0].plan_updated_at).toBeUndefined();
  });

  it("deletes a trip after the key is typed", async () => {
    const fake = seed();
    expect(await deleteTripAction("JOH-JUL27", " joh-jul27 ")).toEqual({ ok: true });
    expect(fake.tables.trips.map((t) => t.id)).toEqual(["t2"]);
    expect(fake.tables.ai_itinerary_suggestions).toEqual([{ id: "s2", trip_id: "t2" }]);
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("never touches visit notes or their photos when deleting a trip: the database unlinks them (on delete set null)", async () => {
    const fake = seed();
    const notes = [{ id: "n1", trip_id: "t1", plan_item_id: "i1", company_id: "c1", body_text: "Bought 300 bags" }];
    const photos = [{ id: "p1", note_id: "n1", storage_path: "n1/p1.jpg" }];
    fake.tables.company_visit_notes = notes.map((n) => ({ ...n }));
    fake.tables.company_visit_note_photos = photos.map((p) => ({ ...p }));
    expect(await deleteTripAction("JOH-JUL27", "JOH-JUL27")).toEqual({ ok: true });
    expect(fake.calls.filter((c) => c.table === "company_visit_notes" || c.table === "company_visit_note_photos")).toEqual([]);
    expect(fake.storageCalls).toEqual([]);
    expect(fake.tables.company_visit_notes).toEqual(notes);
    expect(fake.tables.company_visit_note_photos).toEqual(photos);
  });

  it("deletes suggestions linked to the trip's drafts", async () => {
    const fake = seed();
    fake.tables.ai_itinerary_suggestions.push({ id: "s3", trip_id: null, draft_id: "d1" }, { id: "s4", trip_id: null, draft_id: "d2" });
    expect(await deleteTripAction("JOH-JUL27", "JOH-JUL27")).toEqual({ ok: true });
    expect(fake.tables.ai_itinerary_suggestions.map((t) => t.id).sort()).toEqual(["s2", "s4"]);
  });

  it("does not delete when the drafts lookup fails", async () => {
    const fake = seed({ "trip_drafts:select": "boom" });
    expect((await deleteTripAction("JOH-JUL27", "JOH-JUL27")).ok).toBe(false);
    expect(fake.tables.trips.map((t) => t.id)).toContain("t1");
    expect(fake.tables.ai_itinerary_suggestions.map((t) => t.id)).toContain("s1");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a wrong key", async () => {
    const fake = seed();
    expect(await deleteTripAction("JOH-JUL27", "JOH")).toEqual({ ok: false, error: "Type the trip key to confirm." });
    expect(fake.tables.trips.map((t) => t.id)).toContain("t1");
  });

  it.each(["expenses", "trip_driver_costs"])("refuses a trip with rows in %s", async (table) => {
    const fake = seed();
    fake.tables[table] = [{ id: "x1", trip_id: "t1" }];
    expect(await deleteTripAction("JOH-JUL27", "JOH-JUL27")).toEqual({
      ok: false,
      error: "This trip has expenses or driver costs recorded. Remove them before deleting the trip.",
    });
    expect(fake.tables.trips.map((t) => t.id)).toContain("t1");
    expect(fake.tables.ai_itinerary_suggestions.map((t) => t.id)).toContain("s1");
  });

  it("does not report success when the trips delete fails", async () => {
    const fake = seed({ "trips:delete": "boom" });
    const result = await deleteTripAction("JOH-JUL27", "JOH-JUL27");
    expect(result.ok).toBe(false);
    expect(revalidatePath).not.toHaveBeenCalledWith("/");
    expect(fake.tables.trips.map((t) => t.id)).toContain("t1");
  });

  it("does not delete when the suggestions delete fails", async () => {
    const fake = seed({ "ai_itinerary_suggestions:delete": "boom" });
    expect((await deleteTripAction("JOH-JUL27", "JOH-JUL27")).ok).toBe(false);
    expect(fake.tables.trips.map((t) => t.id)).toContain("t1");
  });

  it.each(["expenses", "trip_driver_costs"])("does not delete when the %s check fails", async (table) => {
    const fake = seed({ [`${table}:select`]: "boom" });
    expect((await deleteTripAction("JOH-JUL27", "JOH-JUL27")).ok).toBe(false);
    expect(fake.tables.trips.map((t) => t.id)).toContain("t1");
    expect(fake.tables.ai_itinerary_suggestions.map((t) => t.id)).toContain("s1");
  });

  it("delete is staff only", async () => {
    const fake = seed();
    h.staff = false;
    expect(await deleteTripAction("JOH-JUL27", "JOH-JUL27")).toEqual({ ok: false, error: "Only signed-in Wolthers staff can change the plan." });
    expect(fake.tables.trips.map((t) => t.id)).toContain("t1");
  });

  it("sets, refuses and clears a visit's host", async () => {
    const fake = seed();
    Object.assign(fake.tables.trip_plan_items[0], { company_id: "c1" });
    fake.tables.companies = [{ id: "c1", name: "Fazenda Boa Vista", fantasy_name: null }];
    fake.tables.contacts = [
      { id: "h1", company_id: "c1", name: "João" },
      { id: "h2", company_id: "c2", name: "Elsewhere" },
    ];
    expect(await setVisitHostAction("i1", "h2")).toEqual({ ok: false, error: "That contact is no longer in sys for this company." });
    expect(fake.tables.trip_plan_items[0].host_contact_id).toBeUndefined();
    expect(await setVisitHostAction("i1", "h1")).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0].host_contact_id).toBe("h1");
    expect(await setVisitHostAction("i1", null)).toEqual({ ok: true });
    expect(fake.tables.trip_plan_items[0].host_contact_id).toBeNull();
  });

  it("accepts a host from another office of the same company, not from another company", async () => {
    const fake = seed();
    h.admin = fakeAdmin(
      {
        trip_plan_items: fake.tables.trip_plan_items.map((r) => ({ ...r, company_id: "guax" })),
        trips: fake.tables.trips,
        companies: [{ id: "guax", name: "Cooxupé Guaxupé", fantasy_name: null }],
        contacts: [
          { id: "santos-c", company_id: "santos", name: "Beto" },
          { id: "carpec-c", company_id: "carpec", name: "Carlos" },
        ],
      },
      { trip_search_companies: [{ id: "santos", name: "Cooxupé Santos", fantasy_name: null, city: "Santos" }, { id: "carpec", name: "Carpec", fantasy_name: null, city: "X" }] },
    ).client;
    expect(await setVisitHostAction("i1", "santos-c")).toEqual({ ok: true });
    expect(await setVisitHostAction("i1", "carpec-c")).toEqual({ ok: false, error: "That contact is no longer in sys for this company." });
  });

  it("reports a failed host read or update instead of success", async () => {
    const fake = seed({ "trip_plan_items:update": "boom" });
    Object.assign(fake.tables.trip_plan_items[0], { company_id: "c1" });
    fake.tables.companies = [{ id: "c1", name: "Fazenda Boa Vista", fantasy_name: null }];
    fake.tables.contacts = [{ id: "h1", company_id: "c1", name: "João" }];
    expect((await setVisitHostAction("i1", "h1")).ok).toBe(false);
    expect((await setVisitHostAction("i1", null)).ok).toBe(false);
  });

  describe("addVisitHostAction", () => {
    function seedVisit(contacts: Record<string, unknown>[] = [], failures: Record<string, string> = {}) {
      const fake = fakeAdmin(
        {
          trips: [{ id: "t1", access_code: "JOH-JUL27", start_date: "2027-07-06", end_date: "2027-07-09" }],
          trip_plan_items: [{ id: "i1", trip_id: "t1", company_id: "co1", kind: "visit" }],
          contacts,
        },
        {},
        failures,
      );
      h.admin = fake.client;
      return fake;
    }
    const ana = { name: "  Ana Souza ", role: "Trader", email: "Ana@Coop.com.br", phone: "+55 35 9999" };

    it("saves a new person under the visited office and makes them host", async () => {
      const fake = seedVisit();
      const result = await addVisitHostAction("i1", ana);
      const inserts = fake.calls.filter((c) => c.table === "contacts" && c.op === "insert");
      expect(inserts).toHaveLength(1);
      expect(inserts[0].payload).toEqual({ company_id: "co1", name: "Ana Souza", role: "Trader", email: "Ana@Coop.com.br", phone: "+55 35 9999", is_active: true, created_by: "u1" });
      const id = fake.tables.contacts[0].id as string;
      expect(fake.tables.trip_plan_items[0].host_contact_id).toBe(id);
      expect(result).toEqual({ ok: true, value: { contactId: id, existing: false } });
    });

    it("reuses a contact the office already has under that email, in any letter case", async () => {
      const fake = seedVisit([{ id: "c9", company_id: "co1", name: "Ana", email: "ana@coop.com.br", is_active: true }]);
      expect(await addVisitHostAction("i1", ana)).toEqual({ ok: true, value: { contactId: "c9", existing: true } });
      expect(fake.calls.some((c) => c.table === "contacts" && c.op === "insert")).toBe(false);
      expect(fake.tables.trip_plan_items[0].host_contact_id).toBe("c9");
    });

    it("escapes wildcards in the email lookup", async () => {
      const fake = seedVisit([{ id: "c9", company_id: "co1", name: "Xavier", email: "xavier@coop.com.br", is_active: true }]);
      await addVisitHostAction("i1", { name: "Ana", email: "x_vier@coop.com.br" });
      expect(fake.tables.trip_plan_items[0].host_contact_id).not.toBe("c9");
      expect(fake.calls.some((c) => c.table === "contacts" && c.op === "insert")).toBe(true);
    });

    const INACTIVE = "That email belongs to someone marked inactive in sys. Reactivate them there first.";
    const writes = (fake: ReturnType<typeof seedVisit>) =>
      fake.calls.filter((c) => c.op !== "select").map((c) => `${c.table}:${c.op}`);

    it("refuses an inactive contact with that email and writes nothing", async () => {
      const fake = seedVisit([{ id: "c9", company_id: "co1", name: "Ana", email: "ana@coop.com.br", is_active: false }]);
      expect(await addVisitHostAction("i1", ana)).toEqual({ ok: false, error: INACTIVE });
      expect(writes(fake)).toEqual([]);
      expect(fake.tables.contacts[0].is_active).toBe(false);
      expect(fake.tables.trip_plan_items[0].host_contact_id).toBeUndefined();
    });

    /** The other person's insert lands first (pushing `theirs`); ours hits the unique index. */
    function race(fake: ReturnType<typeof seedVisit>, theirs: Record<string, unknown>) {
      const real = h.admin as { from: (t: string) => unknown };
      h.admin = {
        ...real,
        from: (t: string) => {
          if (t !== "contacts") return real.from(t);
          const reader = real.from(t) as { insert: unknown };
          const racer: Record<string, unknown> = {
            ...(reader as object),
            insert: () => {
              fake.tables.contacts.push(theirs);
              const failed: Record<string, unknown> = {
                select: () => failed,
                single: () => failed,
                then: (res: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "contacts_company_email_unique"' } }).then(res),
              };
              return failed;
            },
          };
          return racer;
        },
      };
    }

    it("reuses the existing contact when two people add the same email at once", async () => {
      const fake = seedVisit();
      race(fake, { id: "c-other", company_id: "co1", name: "Ana S.", email: "ana@coop.com.br", is_active: true });
      expect(await addVisitHostAction("i1", ana)).toEqual({ ok: true, value: { contactId: "c-other", existing: true } });
      expect(fake.tables.trip_plan_items[0].host_contact_id).toBe("c-other");
    });

    it("refuses an inactive contact found after a clash on the same email, without touching the visit", async () => {
      const fake = seedVisit();
      race(fake, { id: "c-other", company_id: "co1", name: "Ana S.", email: "ana@coop.com.br", is_active: false });
      expect(await addVisitHostAction("i1", ana)).toEqual({ ok: false, error: INACTIVE });
      expect(writes(fake).filter((w) => w !== "contacts:insert")).toEqual([]);
      expect(fake.tables.trip_plan_items[0].host_contact_id).toBeUndefined();
    });

    it("says the contact was saved but not made host when the host update fails", async () => {
      const fake = seedVisit([], { "trip_plan_items:update": "boom" });
      expect(await addVisitHostAction("i1", ana)).toEqual({ ok: false, error: "Saved to sys, but couldn't make them host. Pick them from the list." });
      expect(fake.tables.contacts).toHaveLength(1);
    });

    it("reports a failed host update for an existing contact as a plain failure", async () => {
      seedVisit([{ id: "c9", company_id: "co1", name: "Ana", email: "ana@coop.com.br", is_active: true }], { "trip_plan_items:update": "boom" });
      expect(await addVisitHostAction("i1", ana)).toEqual({ ok: false, error: "Something went wrong. Try again, or reload the page." });
    });

    it("explains bad input", async () => {
      seedVisit();
      expect(await addVisitHostAction("i1", { name: "  " })).toEqual({ ok: false, error: "Give the host a name." });
      expect(await addVisitHostAction("i1", { name: "Ana", email: "Ana <ana@x.com>" })).toEqual({ ok: false, error: "That email address doesn't look right." });
      expect(await addVisitHostAction("i1", { name: "Ana", role: "r".repeat(51) })).toEqual({ ok: false, error: "Keep the role under 50 characters." });
      expect(await addVisitHostAction("i1", { name: "Ana", phone: "1".repeat(31) })).toEqual({ ok: false, error: "Keep the phone number under 30 characters." });
    });

    it("refuses an email over 255 characters", async () => {
      const fake = seedVisit();
      const long = `${"a".repeat(250)}@x.com`;
      expect(long).toHaveLength(256);
      expect(await addVisitHostAction("i1", { name: "Ana", email: long })).toEqual({ ok: false, error: "That email address doesn't look right." });
      expect(fake.calls).toEqual([]);
      expect((await addVisitHostAction("i1", { name: "Ana", email: long.slice(1) })).ok).toBe(true);
    });

    it("fails without touching the visit when the insert fails", async () => {
      const fake = seedVisit([], { "contacts:insert": "boom" });
      expect((await addVisitHostAction("i1", ana)).ok).toBe(false);
      expect(fake.calls.some((c) => c.table === "trip_plan_items" && c.op === "update")).toBe(false);
    });

    it("is staff only", async () => {
      seedVisit();
      h.staff = false;
      expect((await addVisitHostAction("i1", ana)).ok).toBe(false);
    });
  });
});

describe("saveVisitAddressAction", () => {
  const form: AddressForm = { street: "Rod. BR 146", number: "100", area: "Japy", zip: "", town: "Guaxupe", state: "MG", country: "" };
  const ADDRESS_QUERY = "Rod. BR 146, 100, Japy, Guaxupe, MG, Brasil";
  const TOWN_QUERY = "Guaxupe, MG, Brasil";

  type Reply = { lat: number; lng: number; location_type: string; partial?: boolean } | null;
  const fetchMock = vi.fn();

  type Place = { name: string; town: string; lat: number; lng: number };
  function google(replies: Record<string, Reply>, places: Place[] = []) {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("places:searchText")) {
        const found = places.map((p, i) => ({
          id: `p${i}`, displayName: { text: p.name }, location: { latitude: p.lat, longitude: p.lng },
          addressComponents: [{ longText: p.town, types: ["administrative_area_level_2"] }],
        }));
        return { ok: true, json: async () => ({ places: found }) };
      }
      const hit = Object.entries(replies).find(([q]) => url.includes(`address=${encodeURIComponent(q)}&`));
      const r = hit?.[1];
      const body = r
        ? { status: "OK", results: [{ geometry: { location: { lat: r.lat, lng: r.lng }, location_type: r.location_type }, ...(r.partial ? { partial_match: true } : {}) }] }
        : { status: "ZERO_RESULTS", results: [] };
      return { ok: true, json: async () => body };
    });
  }

  function seedAddress(failures: Record<string, string> = {}) {
    const fake = fakeAdmin({
      trips: [{ id: "t1", access_code: "JOH-JUL27", start_date: "2027-07-06", end_date: "2027-07-09" }],
      trip_key_aliases: [],
      trip_plan_items: [
        { id: "v1", trip_id: "t1", group_id: "g1", day: "2027-07-07", kind: "visit", company_id: "co1", company_location_id: "loc1", lat: -1, lng: -1, town: "Old", location_precision: "city" },
        { id: "m1", trip_id: "t1", group_id: "g1", day: "2027-07-07", kind: "meal", company_id: null },
      ],
      companies: [{ id: "co1", name: "Coop", latitude: -1, longitude: -1 }],
    }, {}, failures);
    h.admin = fake.client;
    return fake;
  }

  const writes = (fake: ReturnType<typeof seedAddress>, table: string) => fake.calls.filter((c) => c.table === table && c.op === "update");

  beforeEach(() => {
    h.staff = true;
    h.replanDay.mockReset();
    revalidatePath.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("saves the address to sys, and moves the visit to the exact spot Google finds", async () => {
    const fake = seedAddress();
    google({ [ADDRESS_QUERY]: { lat: -21.29, lng: -46.7, location_type: "ROOFTOP" } });
    expect(await saveVisitAddressAction("v1", form)).toEqual({ ok: true, value: "address" });
    expect(fetchMock.mock.calls[0][0]).toContain(encodeURIComponent(ADDRESS_QUERY));
    expect(writes(fake, "companies")[0].payload).toEqual({
      street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy", zip_code: null, city: "Guaxupe", state: "MG", country: null, latitude: -21.29, longitude: -46.7,
    });
    expect(writes(fake, "companies")[0].filters).toEqual(["id=co1"]);
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ lat: -21.29, lng: -46.7, town: "Guaxupe", location_precision: "address", company_location_id: null });
    expect(h.replanDay).toHaveBeenCalled();
  });

  it("puts the visit at the town centre, and clears the company's stored point, when Google can't find the exact spot", async () => {
    const fake = seedAddress();
    google({
      [ADDRESS_QUERY]: { lat: -21.5, lng: -46.9, location_type: "GEOMETRIC_CENTER", partial: true },
      [TOWN_QUERY]: { lat: -21.3, lng: -46.71, location_type: "APPROXIMATE" },
    });
    expect(await saveVisitAddressAction("v1", form)).toEqual({ ok: true, value: "town" });
    expect(writes(fake, "companies")[0].payload).toMatchObject({ latitude: null, longitude: null });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ lat: -21.3, lng: -46.71, town: "Guaxupe", location_precision: "city", company_location_id: null });
    expect(h.replanDay).toHaveBeenCalled();
  });

  it("finds a highway address by the company itself on Google Places, in the same town", async () => {
    const fake = seedAddress();
    google(
      { [ADDRESS_QUERY]: { lat: -21.5, lng: -46.9, location_type: "GEOMETRIC_CENTER", partial: true } },
      [
        { name: "Coop Posto de Gasolina", town: "Muzambinho", lat: -21.37, lng: -46.52 },
        { name: "Coop - Cooperativa Regional", town: "Guaxupé", lat: -21.31, lng: -46.73 },
      ],
    );
    expect(await saveVisitAddressAction("v1", form)).toEqual({ ok: true, value: "address" });
    // The address is saved to sys; the spot Places found moves the visit only.
    expect(writes(fake, "companies")[0].payload).toMatchObject({ street: "Rod. BR 146", latitude: null, longitude: null });
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ lat: -21.31, lng: -46.73, location_precision: "address" });
  });

  it("still saves the address when Google finds neither, and leaves the visit where it was", async () => {
    const fake = seedAddress();
    google({});
    expect(await saveVisitAddressAction("v1", form)).toEqual({ ok: true, value: "unchanged" });
    expect(writes(fake, "companies")).toHaveLength(1);
    expect(writes(fake, "trip_plan_items")).toHaveLength(0);
    expect(h.replanDay).not.toHaveBeenCalled();
    expect(fake.tables.trip_plan_items[0]).toMatchObject({ lat: -1, company_location_id: "loc1" });
  });

  it("looks up only the town when there is no street", async () => {
    seedAddress();
    google({ [TOWN_QUERY]: { lat: -21.3, lng: -46.71, location_type: "APPROXIMATE" } });
    expect(await saveVisitAddressAction("v1", { ...form, street: "" })).toEqual({ ok: true, value: "town" });
    const geocoded = fetchMock.mock.calls.filter((c) => String(c[0]).includes("geocode"));
    expect(geocoded).toHaveLength(1);
    expect(geocoded[0][0]).toContain(encodeURIComponent(TOWN_QUERY));
  });

  it.each(["", "   "])("refuses a town of %j and writes nothing", async (town) => {
    const fake = seedAddress();
    expect(await saveVisitAddressAction("v1", { ...form, town })).toEqual({ ok: false, error: "Give at least the town." });
    expect(fake.calls.filter((c) => c.op !== "select")).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a line over its limit and writes nothing", async () => {
    const fake = seedAddress();
    expect(await saveVisitAddressAction("v1", { ...form, number: "1".repeat(21) })).toEqual({
      ok: false, error: "One of the lines is too long. Shorten it and save again.",
    });
    expect(fake.calls.filter((c) => c.op !== "select")).toHaveLength(0);
  });

  it("is staff only", async () => {
    seedAddress();
    h.staff = false;
    expect(await saveVisitAddressAction("v1", form)).toEqual({ ok: false, error: "Only signed-in Wolthers staff can change the plan." });
  });

  it("refuses an item with no company", async () => {
    const fake = seedAddress();
    const result = await saveVisitAddressAction("m1", form);
    expect(result).toEqual({ ok: false, error: "That item is no longer in the plan. Reload the page." });
    expect(writes(fake, "companies")).toHaveLength(0);
  });

  it("says so, and doesn't move the visit, when the company is gone from sys", async () => {
    const fake = seedAddress();
    fake.tables.trip_plan_items[0].company_id = "gone";
    google({ [ADDRESS_QUERY]: { lat: -21.29, lng: -46.7, location_type: "ROOFTOP" } });
    expect(await saveVisitAddressAction("v1", form)).toEqual({ ok: false, error: "That company is no longer in sys." });
    expect(writes(fake, "trip_plan_items")).toHaveLength(0);
  });

  it("doesn't move the visit when saving the company fails", async () => {
    const fake = seedAddress({ "companies:update": "boom" });
    google({ [ADDRESS_QUERY]: { lat: -21.29, lng: -46.7, location_type: "ROOFTOP" } });
    expect((await saveVisitAddressAction("v1", form)).ok).toBe(false);
    expect(writes(fake, "trip_plan_items")).toHaveLength(0);
  });
});
