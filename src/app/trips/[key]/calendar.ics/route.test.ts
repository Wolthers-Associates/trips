import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/client-access", () => ({ clientAccess: vi.fn() }));

import { GET } from "./route";

const seed = (failures = {}) => {
  h.admin = fakeAdmin(
    {
      trips: [{ id: "t1", access_code: "JOH-JUL27", title: "Joh Joh", start_date: "2027-07-06", end_date: "2027-07-07", start_place: null, end_place: null }],
      trip_key_aliases: [{ key: "OLD-KEY", trip_id: "t1" }],
      trip_clients: [],
      trip_people: [{ id: "p1", trip_id: "t1", role: "traveller", sort: 0, guest_name: "Roger", guest_email: "roger@johjoh.com" }],
      trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }],
      trip_plan_items: [{ id: "i1", trip_id: "t1", group_id: "g1", day: "2027-07-06", kind: "visit", starts_at: "14:00:00", ends_at: "16:30:00", title: "Cooxupé", status: "proposed", status_note: "ok on WhatsApp", notes: "call João", booking_ref: "SECRET", sort: 0 }],
    },
    {},
    failures,
  ).client;
};
const get = (key: string) => GET(new Request("https://trips.wolthers.com/x"), { params: Promise.resolve({ key }) });

describe("GET /trips/[key]/calendar.ics", () => {
  beforeEach(() => seed());

  it("answers without a sign-in, with nothing internal in it", async () => {
    const res = await get("joh-jul27");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    const body = await res.text();
    expect(body).toContain("SUMMARY:Cooxupé");
    for (const secret of ["call João", "WhatsApp", "SECRET", "johjoh.com"]) expect(body).not.toContain(secret);
  });

  it("answers an old key itself, so a renamed trip keeps its subscribers", async () => {
    const res = await get("OLD-KEY");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("https://trips.wolthers.com/trips/JOH-JUL27");
  });

  it("is a 404 for an unknown key", async () => {
    expect((await get("NOPE")).status).toBe(404);
  });

  it("fails rather than sending an empty calendar when the schedule can't be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    seed({ "trip_plan_items:select": "timeout" });
    expect((await get("JOH-JUL27")).status).toBe(503);
    log.mockRestore();
  });
});
