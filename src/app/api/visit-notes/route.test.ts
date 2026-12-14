import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({
  admin: null as unknown,
  viewer: null as unknown,
  access: null as unknown,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => h.viewer }));
vi.mock("@/lib/auth/client-access", () => ({
  normaliseEmail: (e: string) => e.trim().toLowerCase(),
  clientAccess: async () => h.access,
}));

import { GET } from "./route";

const call = (itemId: string | null = "i1") =>
  GET(new NextRequest(`https://trips.wolthers.com/api/visit-notes${itemId === null ? "" : `?itemId=${itemId}`}`));

const STAFF = { kind: "staff", profileId: "u1", name: "Daniel", email: "d@wolthers.com" };
const note = (id: string, extra: Record<string, unknown>) => ({
  id,
  company_id: "c1",
  trip_id: "t1",
  plan_item_id: "i1",
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: id }] }] },
  body_text: id,
  template: null,
  share_with_host: false,
  author_profile_id: null,
  author_email: null,
  author_name: "Someone",
  created_at: "2027-07-07T10:00:00Z",
  updated_at: "2027-07-07T10:00:00Z",
  ...extra,
});

let fake: ReturnType<typeof fakeAdmin>;
function seed(failures: Record<string, string> = {}) {
  fake = fakeAdmin(
    {
      trip_plan_items: [
        { id: "i1", trip_id: "t1", kind: "visit", company_id: "c1" },
        { id: "i2", trip_id: "t1", kind: "visit", company_id: null },
        { id: "i3", trip_id: "t1", kind: "meal", company_id: null },
        { id: "i9", trip_id: "t9", kind: "visit", company_id: "c1" },
      ],
      company_visit_notes: [
        note("staff-private", { author_profile_id: "u1", author_name: "Daniel", created_at: "2027-07-07T12:00:00Z" }),
        note("staff-shared", { author_profile_id: "u2", author_name: "Rasmus", share_with_host: true, created_at: "2027-07-07T11:00:00Z" }),
        note("host-own", { author_email: "host@c1.com", author_name: "Hosty", created_at: "2027-07-07T10:00:00Z" }),
        note("guest-private", { author_email: "guest@x.com", author_name: "Guest", created_at: "2027-07-07T09:00:00Z" }),
      ],
      company_visit_note_photos: [
        { id: "p1", note_id: "staff-shared", storage_path: "staff-shared/p1.jpg", width: 10, height: 20, sort: 0, transcript: "hi", transcript_status: "done" },
        { id: "p2", note_id: "staff-private", storage_path: "staff-private/p2.jpg", width: 10, height: 20, sort: 0, transcript: null, transcript_status: "pending" },
      ],
    },
    {},
    failures,
  );
  h.admin = fake.client;
}

describe("GET /api/visit-notes", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.viewer = STAFF;
    h.access = null;
    seed();
  });

  it("is 401 for a link-only visitor, with no notes and no photo links", async () => {
    h.viewer = { kind: "public" };
    const res = await call();
    expect(res.status).toBe(401);
    const text = JSON.stringify(await res.json());
    expect(text).not.toContain("staff-shared");
    expect(text).not.toContain("storage.test");
    expect(fake.calls.filter((c) => c.table === "company_visit_notes")).toEqual([]);
  });

  it("is 401 for a signed-in client who is on no trip", async () => {
    h.viewer = { kind: "client", userId: "x", email: "lost@x.com" };
    h.access = null;
    expect((await call()).status).toBe(401);
  });

  it("gives staff every note, newest first, with photo links, and canWrite", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.canWrite).toBe(true);
    expect(body.notes.map((n: { id: string }) => n.id)).toEqual(["staff-private", "staff-shared", "host-own", "guest-private"]);
    expect(body.notes[0]).toMatchObject({ mine: true, canEdit: true, canDelete: true, authorName: "Daniel" });
    expect(body.notes[1]).toMatchObject({ mine: false, canEdit: false, canDelete: true, shareWithHost: true });
    expect(body.notes[1].photos).toEqual([
      {
        id: "p1",
        url: "https://storage.test/sign/staff-shared/p1.jpg",
        thumbUrl: "https://storage.test/sign/staff-shared/p1.thumb.jpg",
        width: 10,
        height: 20,
        transcript: "hi",
        status: "done",
      },
    ]);
  });

  it("gives a client from the visited company only shared notes and their own", async () => {
    h.viewer = { kind: "client", userId: "x", email: "Host@C1.com" };
    h.access = { name: "Hosty", tripIds: ["t1"], companyIds: ["c1"] };
    const body = await (await call()).json();
    expect(body.notes.map((n: { id: string }) => n.id)).toEqual(["staff-shared", "host-own"]);
    expect(body.notes[1]).toMatchObject({ mine: true, canEdit: true });
    expect(body.canWrite).toBe(true);
    expect(JSON.stringify(body)).not.toContain("staff-private/p2.jpg");
  });

  it("says whose drafts the composer keeps: an opaque id of the reader, never the email", async () => {
    const owner = (who: string) => createHash("sha256").update(who).digest("hex").slice(0, 16);
    expect((await (await call()).json()).draftOwner).toBe(owner("staff:u1"));
    h.viewer = { kind: "client", userId: "x", email: " Guest@X.com " };
    h.access = { name: "Guest", tripIds: ["t1"], companyIds: [] };
    const body = await (await call()).json();
    expect(body.draftOwner).toBe(owner("client:guest@x.com"));
    expect(body.draftOwner).not.toContain("guest");
  });

  it("gives a client traveller on the trip every note, and canWrite", async () => {
    h.viewer = { kind: "client", userId: "x", email: "guest@x.com" };
    h.access = { name: "Guest", tripIds: ["t1"], companyIds: ["c7"] };
    const body = await (await call()).json();
    expect(body.notes).toHaveLength(4);
    expect(body.canWrite).toBe(true);
  });

  it("is 404 for a client asking about a visit on a trip they can't see", async () => {
    h.viewer = { kind: "client", userId: "x", email: "guest@x.com" };
    h.access = { name: "Guest", tripIds: ["t1"], companyIds: [] };
    const res = await call("i9");
    expect(res.status).toBe(404);
    expect(fake.calls.filter((c) => c.table === "company_visit_notes")).toEqual([]);
  });

  it("is 404 for an unknown item and 400 without an itemId", async () => {
    expect((await call("nope")).status).toBe(404);
    expect((await call(null)).status).toBe(400);
  });

  it("says nobody can write on a free-text visit or on a non-visit, even staff", async () => {
    expect(await (await call("i2")).json()).toMatchObject({ notes: [], canWrite: false });
    expect(await (await call("i3")).json()).toMatchObject({ notes: [], canWrite: false });
  });

  it("is 500 when the item can't be read", async () => {
    seed({ "trip_plan_items:select": "boom" });
    const res = await call();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Could not load notes" });
  });

  it("is 500 when the notes can't be read", async () => {
    seed({ "company_visit_notes:select": "boom" });
    expect((await call()).status).toBe(500);
  });

  it("lists a day's meeting notes: staff get all and may write; a client on the trip gets those open to it, and may not", async () => {
    const TRIP = "5b0c7e1e-2a7c-4c1e-9f1a-1c2d3e4f5a6b";
    const meeting = (id: string, extra: Record<string, unknown>) =>
      note(id, { kind: "meeting", trip_id: TRIP, plan_item_id: null, company_id: null, visit_day: "2027-07-07", visit_title: "", author_profile_id: "u1", ...extra });
    fake = fakeAdmin({
      trips: [{ id: TRIP }],
      company_visit_notes: [meeting("m1", { audience: "staff" }), meeting("m2", { audience: "trip" }), meeting("m3", { audience: "trip", visit_day: "2027-07-08" })],
      company_visit_note_photos: [],
      company_visit_note_recordings: [],
    });
    h.admin = fake.client;
    const anchor = encodeURIComponent(`meeting:${TRIP}:2027-07-07`);
    let res = await call(anchor);
    expect(res.status).toBe(200);
    let body = await res.json();
    expect(body.notes.map((n: { id: string }) => n.id).sort()).toEqual(["m1", "m2"]);
    expect(body.canWrite).toBe(true);
    h.viewer = { kind: "client", userId: "x", email: "ola@buyer.com" };
    h.access = { tripIds: [TRIP], companyIds: [], name: "Ola" };
    res = await call(anchor);
    body = await res.json();
    expect(body.notes.map((n: { id: string }) => n.id)).toEqual(["m2"]);
    expect(body.canWrite).toBe(false);
    // A client on another trip learns nothing, not even that the trip has meeting notes.
    h.access = { tripIds: ["t1"], companyIds: [], name: "Ola" };
    expect((await call(anchor)).status).toBe(404);
  });
});

