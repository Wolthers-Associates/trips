import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/client-access", () => ({ normaliseEmail: (e: string) => e.trim().toLowerCase(), clientAccess: vi.fn() }));

import { meetingNotesFor, notesForItems } from "./load";
import type { NoteReader } from "./access";

const base = { company_id: "c1", trip_id: "t1", plan_item_id: "i1", visit_day: "2027-07-07", visit_title: "Visit", content: { type: "doc", content: [{ type: "paragraph" }] }, body_text: "x", template: null, author_profile_id: null };

function seed(failures: Record<string, string> = {}) {
  const fake = fakeAdmin({
    company_visit_notes: [
      { ...base, id: "n1", share_with_host: false, author_email: "a@x.com", author_name: "Ann", created_at: "2027-07-07T10:00:00Z", updated_at: "2027-07-07T10:00:00Z" },
      { ...base, id: "n2", share_with_host: true, author_email: "b@x.com", author_name: "Bob", created_at: "2027-07-07T11:00:00Z", updated_at: "2027-07-07T11:00:00Z" },
      { ...base, id: "n3", share_with_host: false, author_email: "host@c1.com", author_name: "Hosty", created_at: "2027-07-07T09:00:00Z", updated_at: "2027-07-07T09:00:00Z" },
    ],
    company_visit_note_photos: [
      { id: "p2", note_id: "n2", storage_path: "n2/p2.jpg", width: 10, height: 20, sort: 1, transcript: null, transcript_status: "pending" },
      { id: "p1", note_id: "n2", storage_path: "n2/p1.jpg", width: 10, height: 20, sort: 0, transcript: "hi", transcript_status: "done" },
      { id: "p9", note_id: "n1", storage_path: "n1/p9.jpg", width: 1, height: 1, sort: 0, transcript: null, transcript_status: "pending" },
    ],
  }, {}, failures);
  h.admin = fake.client;
  return fake;
}

const host: NoteReader = { kind: "client", email: "host@c1.com", name: "Hosty", tripIds: ["t1"], companyIds: ["c1"] };

describe("notesForItems", () => {
  it("returns nothing for no items, without a query", async () => {
    const fake = seed();
    expect(await notesForItems([], host)).toEqual({});
    expect(fake.calls).toEqual([]);
  });

  it("hides unshared notes from the host company, and sets mine/canEdit per reader", async () => {
    seed();
    const out = await notesForItems(["i1"], host);
    expect(out.i1.map((n) => n.id)).toEqual(["n2", "n3"]);
    expect(out.i1[0]).toMatchObject({ mine: false, canEdit: false, canDelete: false, authorName: "Bob", cropEstimate: null });
    expect(out.i1[1]).toMatchObject({ mine: true, canEdit: true, canDelete: true });
  });

  it("orders photos by sort, and never reads photos of hidden notes", async () => {
    const fake = seed();
    const out = await notesForItems(["i1"], host);
    expect(out.i1[0].photos.map((p) => [p.id, p.url, p.status])).toEqual([["p1", "https://storage.test/sign/n2/p1.jpg", "done"], ["p2", "https://storage.test/sign/n2/p2.jpg", "pending"]]);
    const photoRead = fake.calls.find((c) => c.table === "company_visit_note_photos");
    expect(photoRead?.filters).toEqual(["note_id in"]);
    // n1 is hidden from the host company: its id is never queried.
    expect(photoRead?.ins?.note_id).toEqual(["n2", "n3"]);
    expect(fake.calls.filter((c) => c.table === "company_visit_note_photos")).toHaveLength(1);
  });

  it("fills urls and thumbnail urls from one batched signing call over readable notes' photos only", async () => {
    const fake = seed();
    const out = await notesForItems(["i1"], host);
    expect(out.i1[0].photos.map((p) => p.url)).toEqual(["https://storage.test/sign/n2/p1.jpg", "https://storage.test/sign/n2/p2.jpg"]);
    expect(out.i1[0].photos.map((p) => p.thumbUrl)).toEqual(["https://storage.test/sign/n2/p1.thumb.jpg", "https://storage.test/sign/n2/p2.thumb.jpg"]);
    expect(fake.storageCalls).toHaveLength(1);
    expect([...(fake.storageCalls[0].args[0] as string[])].sort()).toEqual(["n2/p1.jpg", "n2/p1.thumb.jpg", "n2/p2.jpg", "n2/p2.thumb.jpg"]);
  });

  it("gives a photo with no thumbnail stored a null thumbUrl, and still its url", async () => {
    const fake = seed();
    const storage = fake.client.storage;
    // Storage signs each path on its own: a missing object comes back with an error, the rest are signed.
    h.admin = {
      ...fake.client,
      storage: {
        from: (bucket: string) => ({
          ...storage.from(bucket),
          createSignedUrls: async (paths: string[]) => ({
            data: paths.map((path) =>
              path === "n2/p2.thumb.jpg" ? { path, signedUrl: null, error: "Object not found" } : { path, signedUrl: `https://storage.test/sign/${path}`, error: null },
            ),
            error: null,
          }),
        }),
      },
    };
    const out = await notesForItems(["i1"], host);
    expect(out.i1[0].photos.map((p) => [p.id, p.url, p.thumbUrl])).toEqual([
      ["p1", "https://storage.test/sign/n2/p1.jpg", "https://storage.test/sign/n2/p1.thumb.jpg"],
      ["p2", "https://storage.test/sign/n2/p2.jpg", null],
    ]);
  });

  it("makes no signing call when no readable note has photos", async () => {
    const fake = seed();
    fake.tables.company_visit_note_photos.length = 0;
    fake.storageCalls.length = 0;
    await notesForItems(["i1"], host);
    expect(fake.storageCalls).toEqual([]);
  });

  it("still returns the notes, with null urls, when signing fails", async () => {
    seed({ "storage:createSignedUrls": "down" });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const out = await notesForItems(["i1"], host);
    expect(out.i1.map((n) => n.id)).toEqual(["n2", "n3"]);
    expect(out.i1[0].photos.map((p) => [p.url, p.thumbUrl])).toEqual([[null, null], [null, null]]);
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0][0])).toMatch(/^Photo links:/);
    err.mockRestore();
  });

  it("gives staff everything, editable only when their own", async () => {
    seed();
    const staff: NoteReader = { kind: "staff", profileId: "u1", name: "Daniel" };
    const out = await notesForItems(["i1"], staff);
    expect(out.i1.map((n) => n.id)).toEqual(["n2", "n1", "n3"]);
    expect(out.i1.every((n) => !n.canEdit && n.canDelete)).toBe(true);
  });
  it("gives staff the estimate a note sent to sys, read in one query", async () => {
    const fake = seed();
    (fake.tables.company_visit_notes as Record<string, unknown>[])[1].crop_estimate_id = "e1";
    fake.tables.bi_crop_estimates = [
      { id: "e1", crop: "26/27", arabica: "4.200", conilon: null, created_at: "2026-12-14T17:00:00Z" },
      { id: "e2", crop: "26/27", arabica: 9, conilon: 9, created_at: "2026-12-14T17:00:00Z" },
    ];
    const staff: NoteReader = { kind: "staff", profileId: "u1", name: "Daniel" };
    const out = await notesForItems(["i1"], staff);
    const byId = Object.fromEntries(out.i1.map((n) => [n.id, n.cropEstimate]));
    expect(byId).toEqual({ n1: null, n2: { crop: "26/27", arabica: 4.2, conilon: null, addedAt: "2026-12-14T17:00:00Z" }, n3: null });
    const reads = fake.calls.filter((c) => c.table === "bi_crop_estimates");
    expect(reads).toHaveLength(1);
    expect(reads[0].ins?.id).toEqual(["e1"]);
  });

  it("never gives a client sys's estimate, and doesn't read it", async () => {
    const fake = seed();
    (fake.tables.company_visit_notes as Record<string, unknown>[])[1].crop_estimate_id = "e1";
    fake.tables.bi_crop_estimates = [{ id: "e1", crop: "26/27", arabica: 4.2, conilon: null, created_at: "2026-12-14T17:00:00Z" }];
    const out = await notesForItems(["i1"], host);
    expect(out.i1.every((n) => n.cropEstimate === null)).toBe(true);
    expect(fake.calls.some((c) => c.table === "bi_crop_estimates")).toBe(false);
  });

  it("makes no estimate read when no note sent one", async () => {
    const fake = seed();
    await notesForItems(["i1"], { kind: "staff", profileId: "u1", name: "Daniel" });
    expect(fake.calls.some((c) => c.table === "bi_crop_estimates")).toBe(false);
  });

  it("throws when the estimates can't be read", async () => {
    const fake = seed({ "bi_crop_estimates:select": "down" });
    (fake.tables.company_visit_notes as Record<string, unknown>[])[1].crop_estimate_id = "e1";
    await expect(notesForItems(["i1"], { kind: "staff", profileId: "u1", name: "Daniel" })).rejects.toThrow("down");
  });

  it("reports a photo stuck pending for over 2 minutes as failed, but not a fresh one", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-07-07T12:00:00Z"));
    try {
      const fake = seed();
      const photos = fake.tables.company_visit_note_photos as Record<string, unknown>[];
      photos[0].created_at = "2027-07-07T11:57:59Z"; // p2: 2m01s old, pending
      photos.push({ id: "p3", note_id: "n2", storage_path: "n2/p3.jpg", width: 1, height: 1, sort: 2, transcript: null, transcript_status: "pending", created_at: "2027-07-07T11:58:30Z" }); // 1m30s
      photos.push({ id: "p4", note_id: "n2", storage_path: "n2/p4.jpg", width: 1, height: 1, sort: 3, transcript: "old", transcript_status: "done", created_at: "2027-07-01T00:00:00Z" });
      const out = await notesForItems(["i1"], host);
      const byId = Object.fromEntries(out.i1[0].photos.map((p) => [p.id, p.status]));
      expect(byId).toEqual({ p1: "done", p2: "failed", p3: "pending", p4: "done" });
    } finally {
      vi.useRealTimers();
    }
  });

  describe("recordings", () => {
    const rec = (id: string, over: Record<string, unknown> = {}) => ({
      id, note_id: "n2", take_id: "tk1", part: 1, storage_path: `n2/${id}.m4a`, mime_type: "audio/mp4", duration_ms: 300000,
      recorded_at: "2027-07-07T14:00:00Z", transcript: null, transcript_status: "done", created_at: new Date().toISOString(), ...over,
    });

    it("lists each note's recordings, signed, oldest first", async () => {
      const fake = seed();
      fake.tables.company_visit_note_recordings = [
        rec("r2", { part: 2, recorded_at: "2027-07-07T14:05:00Z", transcript: "second" }),
        rec("r1", { transcript: "first" }),
        rec("r9", { note_id: "n1", storage_path: "n1/r9.m4a" }),
      ];
      const out = await notesForItems(["i1"], host);
      expect(out.i1[0].recordings.map((r) => [r.id, r.part, r.url, r.transcript, r.status, r.mimeType, r.durationMs])).toEqual([
        ["r1", 1, "https://storage.test/sign/n2/r1.m4a", "first", "done", "audio/mp4", 300000],
        ["r2", 2, "https://storage.test/sign/n2/r2.m4a", "second", "done", "audio/mp4", 300000],
      ]);
      expect(out.i1[0].recordings[0]).toMatchObject({ takeId: "tk1", recordedAt: "2027-07-07T14:00:00Z" });
      expect(out.i1[1].recordings).toEqual([]);
      const read = fake.calls.find((c) => c.table === "company_visit_note_recordings");
      expect(read?.ins?.note_id).toEqual(["n2", "n3"]);
      expect(fake.storageCalls.filter((c) => c.bucket === "visit-note-audio")).toHaveLength(1);
    });

    it("counts a recording pending for over 10 minutes as failed", async () => {
      const fake = seed();
      fake.tables.company_visit_note_recordings = [
        rec("old", { transcript_status: "pending", created_at: new Date(Date.now() - 11 * 60_000).toISOString() }),
        rec("new", { transcript_status: "pending", created_at: new Date(Date.now() - 9 * 60_000).toISOString(), recorded_at: "2027-07-07T14:05:00Z" }),
      ];
      const out = await notesForItems(["i1"], host);
      expect(out.i1[0].recordings.map((r) => [r.id, r.status])).toEqual([["old", "failed"], ["new", "pending"]]);
    });

    it("counts the 10 minutes from when the typing-up started, not from the part's first upload attempt", async () => {
      const fake = seed();
      const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
      fake.tables.company_visit_note_recordings = [
        // First tried 40 minutes ago on weak signal; uploaded and being typed up since 2 minutes ago.
        rec("retried", { transcript_status: "pending", created_at: ago(40), transcribe_started_at: ago(2) }),
        // Typing up started 11 minutes ago and never finished.
        rec("stuck", { transcript_status: "pending", created_at: ago(12), transcribe_started_at: ago(11), recorded_at: "2027-07-07T14:05:00Z" }),
        // Never started: the row's age counts, as before.
        rec("unstarted", { transcript_status: "pending", created_at: ago(11), transcribe_started_at: null, recorded_at: "2027-07-07T14:10:00Z" }),
      ];
      const selects: string[] = [];
      const from = fake.client.from;
      fake.client.from = (table: string) => {
        const b = from(table);
        if (table === "company_visit_note_recordings") {
          const select = b.select;
          (b as { select: (cols: string) => unknown }).select = (cols: string) => (selects.push(cols), select());
        }
        return b;
      };
      const out = await notesForItems(["i1"], host);
      expect(out.i1[0].recordings.map((r) => [r.id, r.status])).toEqual([["retried", "pending"], ["stuck", "failed"], ["unstarted", "failed"]]);
      expect(selects[0]).toContain("transcribe_started_at");
    });

    it("gives a recording not in Storage yet a null url", async () => {
      const fake = seed();
      fake.tables.company_visit_note_recordings = [rec("r1"), rec("r2", { recorded_at: "2027-07-07T14:05:00Z" })];
      const storage = fake.client.storage;
      h.admin = {
        ...fake.client,
        storage: {
          from: (bucket: string) => ({
            ...storage.from(bucket),
            createSignedUrls: async (paths: string[]) => ({
              data: paths.map((path) =>
                path === "n2/r2.m4a" ? { path, signedUrl: null, error: "Object not found" } : { path, signedUrl: `https://storage.test/sign/${path}`, error: null },
              ),
              error: null,
            }),
          }),
        },
      };
      const out = await notesForItems(["i1"], host);
      expect(out.i1[0].recordings.map((r) => [r.id, r.url])).toEqual([["r1", "https://storage.test/sign/n2/r1.m4a"], ["r2", null]]);
    });
  });
});

describe("meetingNotesFor", () => {
  const TRIP = "5b0c7e1e-2a7c-4c1e-9f1a-1c2d3e4f5a6b";
  const m = (id: string, o: Record<string, unknown>) => ({
    ...base, id, kind: "meeting", trip_id: TRIP, plan_item_id: null, company_id: null, visit_title: "", share_with_host: false,
    author_email: null, author_profile_id: "u1", author_name: "Daniel", created_at: "2027-07-07T10:00:00Z", updated_at: "2027-07-07T10:00:00Z", ...o,
  });
  function seedMeetings() {
    const fake = fakeAdmin({
      company_visit_notes: [
        m("m1", { audience: "staff", visit_title: "Strategy", created_at: "2027-07-07T08:00:00Z" }),
        m("m2", { audience: "trip", visit_title: "Dinner", company_id: "co1", created_at: "2027-07-07T21:00:00Z" }),
        m("m3", { audience: "trip", visit_day: "2027-07-08" }),
        { ...base, id: "v1", kind: "visit", audience: "trip", trip_id: TRIP, share_with_host: false, author_email: "a@x.com", author_name: "Ann", created_at: "a", updated_at: "a" },
      ],
      companies: [{ id: "co1", name: "Nestlé Brasil Ltda", fantasy_name: "Nestlé" }],
      company_visit_note_photos: [],
      company_visit_note_recordings: [],
    });
    h.admin = fake.client;
    return fake;
  }
  const staffReader: NoteReader = { kind: "staff", profileId: "u1", name: "Daniel" };
  const onTrip: NoteReader = { kind: "client", email: "ola@buyer.com", name: "Ola", tripIds: [TRIP], companyIds: ["co1"] };

  it("keys each day's notes by its anchor, newest first, with title, company and who reads it; no visit notes", async () => {
    seedMeetings();
    const out = await meetingNotesFor(TRIP, staffReader);
    expect(Object.keys(out).sort()).toEqual([`meeting:${TRIP}:2027-07-07`, `meeting:${TRIP}:2027-07-08`]);
    const day = out[`meeting:${TRIP}:2027-07-07`];
    expect(day.map((n) => n.id)).toEqual(["m2", "m1"]);
    expect(day[0]).toMatchObject({ kind: "meeting", planItemId: null, companyId: "co1", shareWithHost: true, meeting: { title: "Dinner", companyId: "co1", companyName: "Nestlé" } });
    expect(day[1]).toMatchObject({ shareWithHost: false, meeting: { title: "Strategy", companyId: null, companyName: null }, mine: true, canEdit: true });
  });

  it("a client on the trip gets only those open to the trip; one day only when asked", async () => {
    seedMeetings();
    const out = await meetingNotesFor(TRIP, onTrip, "2027-07-07");
    expect(Object.keys(out)).toEqual([`meeting:${TRIP}:2027-07-07`]);
    expect(out[`meeting:${TRIP}:2027-07-07`].map((n) => n.id)).toEqual(["m2"]);
  });

  it("visit notes say they are visit notes, with no meeting", async () => {
    seed();
    const out = await notesForItems(["i1"], host);
    expect(out.i1[0]).toMatchObject({ kind: "visit", meeting: null });
  });
});
