import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, viewer: null as unknown, access: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => h.viewer }));
vi.mock("@/lib/auth/client-access", () => ({
  normaliseEmail: (e: string) => e.trim().toLowerCase(),
  clientAccess: async () => h.access,
}));

import { deleteRecordingTakeAction, recordingUploadAction, type PartMeta } from "./recording-actions";

const staff = { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" };
const NOTE = "11111111-1111-4111-8111-111111111111";
const PART = "22222222-2222-4222-8222-222222222222";
const TAKE = "33333333-3333-4333-8333-333333333333";
const OTHER_NOTE = "44444444-4444-4444-8444-444444444444";
const OTHER_NOTE_ELSEWHERE = "55555555-5555-4555-8555-555555555555";
const doc = { type: "doc", content: [{ type: "paragraph" }] };

const meta = (over: Partial<PartMeta> = {}): PartMeta => ({
  id: PART, takeId: TAKE, part: 1, mimeType: "audio/mp4", durationMs: 300_000, recordedAt: "2027-07-07T14:02:00.000Z", sizeBytes: 2_000_000, ...over,
});

function seed(extra: Record<string, Record<string, unknown>[]> = {}) {
  const fake = fakeAdmin({
    trip_plan_items: [
      { id: "i1", trip_id: "t1", kind: "visit", company_id: "c1", day: "2027-07-07", title: "Finca Sol" },
      { id: "i3", trip_id: "t1", kind: "visit", company_id: "c1", day: "2027-07-08", title: "Other" },
    ],
    company_visit_notes: [
      { id: OTHER_NOTE, company_id: "c1", trip_id: "t1", plan_item_id: "i3", content: doc, body_text: "", author_profile_id: "u1", author_email: null, author_name: "Daniel" },
      { id: OTHER_NOTE_ELSEWHERE, company_id: "c1", trip_id: "t1", plan_item_id: "i1", content: doc, body_text: "", author_profile_id: "u2", author_email: null, author_name: "Eve" },
    ],
    company_visit_note_recordings: [],
    ...extra,
  });
  h.admin = fake.client;
  return fake;
}
const writes = (fake: ReturnType<typeof seed>) => fake.calls.filter((c) => c.op !== "select");

beforeEach(() => {
  h.viewer = staff;
  h.access = null;
});

describe("recordingUploadAction", () => {
  it("creates the note when it isn't there yet", async () => {
    const fake = seed();
    const r = await recordingUploadAction("i1", NOTE, meta());
    const path = `${NOTE}/${PART}.m4a`;
    expect(r).toEqual({ ok: true, value: { path, token: `tok-${path}` } });
    const noteInsert = fake.calls.find((c) => c.table === "company_visit_notes" && c.op === "insert");
    expect(noteInsert?.payload).toMatchObject({ id: NOTE, body_text: "", company_id: "c1", trip_id: "t1", plan_item_id: "i1", template: null, share_with_host: false, author_profile_id: "u1" });
    const recInsert = fake.calls.find((c) => c.table === "company_visit_note_recordings" && c.op === "insert");
    expect(recInsert?.payload).toMatchObject({
      id: PART, note_id: NOTE, take_id: TAKE, part: 1, storage_path: path, mime_type: "audio/mp4", duration_ms: 300_000,
      size_bytes: 2_000_000, recorded_at: "2027-07-07T14:02:00.000Z", transcript_status: "pending",
    });
    const sign = fake.storageCalls.find((c) => c.op === "createSignedUploadUrl");
    expect(sign).toMatchObject({ bucket: "visit-note-audio", args: [path, { upsert: true }] });
  });

  it("stores the base type, without the codecs", async () => {
    const fake = seed();
    const r = await recordingUploadAction("i1", NOTE, meta({ mimeType: "audio/webm;codecs=opus" }));
    expect(r.ok && r.value?.path).toBe(`${NOTE}/${PART}.webm`);
    expect(fake.tables.company_visit_note_recordings[0]).toMatchObject({ mime_type: "audio/webm" });
  });

  it("for a part already there reuses its row", async () => {
    const fake = seed();
    await recordingUploadAction("i1", NOTE, meta());
    fake.calls.length = 0;
    const r = await recordingUploadAction("i1", NOTE, meta());
    expect(r.ok && r.value?.token).toBe(`tok-${NOTE}/${PART}.m4a`);
    expect(writes(fake)).toEqual([]);
    expect(fake.tables.company_visit_note_recordings).toHaveLength(1);
  });

  it("refuses a part whose id belongs to another note", async () => {
    const fake = seed({ company_visit_note_recordings: [{ id: PART, note_id: OTHER_NOTE, take_id: TAKE, part: 1 }] });
    expect(await recordingUploadAction("i1", NOTE, meta())).toEqual({ ok: false, error: "That note is no longer there. Reload the page." });
    expect(writes(fake)).toEqual([]);
  });

  it("refuses a note on another visit, and someone else's note", async () => {
    const fake = seed();
    expect(await recordingUploadAction("i1", OTHER_NOTE, meta())).toEqual({ ok: false, error: "That note is no longer there. Reload the page." });
    expect(await recordingUploadAction("i1", OTHER_NOTE_ELSEWHERE, meta())).toEqual({ ok: false, error: "Only the author can change this note." });
    expect(writes(fake)).toEqual([]);
  });

  it("refuses the public and an item that isn't a company visit", async () => {
    const fake = seed();
    h.viewer = { kind: "public" };
    expect(await recordingUploadAction("i1", NOTE, meta())).toEqual({ ok: false, error: "Sign in to write notes." });
    h.viewer = staff;
    fake.tables.trip_plan_items.push({ id: "i2", trip_id: "t1", kind: "meal", company_id: null, day: "2027-07-07", title: "Lunch" });
    expect(await recordingUploadAction("i2", NOTE, meta())).toEqual({ ok: false, error: "Notes are only for company visits." });
    expect(writes(fake)).toEqual([]);
  });

  it("refuses the 61st part, but not a part already counted", async () => {
    const parts = Array.from({ length: 60 }, (_, i) => ({ id: `part-${i}`, note_id: NOTE, take_id: TAKE, part: i + 1 }));
    const fake = seed({
      company_visit_notes: [{ id: NOTE, company_id: "c1", trip_id: "t1", plan_item_id: "i1", content: doc, body_text: "", author_profile_id: "u1", author_email: null, author_name: "Daniel" }],
      company_visit_note_recordings: parts,
    });
    const refused = await recordingUploadAction("i1", NOTE, meta());
    expect(refused).toEqual({ ok: false, error: "This note has 5 hours of recordings. Start a new note to record more." });
    expect(writes(fake)).toEqual([]);
    fake.tables.company_visit_note_recordings[0].id = PART;
    expect((await recordingUploadAction("i1", NOTE, meta())).ok).toBe(true);
  });

  it.each([
    ["a non-UUID id", { id: "nope" }],
    ["a non-UUID take id", { takeId: "nope" }],
    ["part 0", { part: 0 }],
    ["a video type", { mimeType: "video/mp4" }],
    ["a file over 25 MB", { sizeBytes: 25 * 1024 * 1024 + 1 }],
    ["a part over 330 seconds", { durationMs: 330_001 }],
    ["an unparseable time", { recordedAt: "yesterday-ish" }],
  ] as [string, Partial<PartMeta>][])("refuses bad parts: %s", async (_name, over) => {
    const fake = seed();
    expect(await recordingUploadAction("i1", NOTE, meta(over))).toEqual({ ok: false, error: "That recording can't be saved. Try again." });
    expect(writes(fake)).toEqual([]);
  });
});

describe("recordingUploadAction: uploads racing", () => {
  const mine = { id: NOTE, company_id: "c1", trip_id: "t1", plan_item_id: "i1", content: doc, body_text: "", author_profile_id: "u1", author_email: null, author_name: "Daniel" };
  const failing = (failures: Record<string, string>, tables: Record<string, Record<string, unknown>[]>) => {
    const fake = fakeAdmin(
      { trip_plan_items: [{ id: "i1", trip_id: "t1", kind: "visit", company_id: "c1", day: "2027-07-07", title: "Finca Sol" }], company_visit_notes: [], company_visit_note_recordings: [], ...tables },
      {},
      failures,
    );
    h.admin = fake.client;
    return fake;
  };

  it("recordingUploadAction: a note created meanwhile by another upload is used", async () => {
    // The first read finds no note; by the time the insert fails, the other tab's note is there.
    const fake = failing({ "company_visit_notes:insert": "duplicate key" }, {});
    const from = fake.client.from;
    fake.client.from = (table: string) => {
      const b = from(table);
      if (table === "company_visit_notes") {
        const insert = b.insert;
        b.insert = (p: unknown) => (fake.tables.company_visit_notes.push({ ...mine }), insert(p));
      }
      return b;
    };
    const r = await recordingUploadAction("i1", NOTE, meta());
    expect(r.ok).toBe(true);
    expect(fake.tables.company_visit_note_recordings).toHaveLength(1);
  });

  it("recordingUploadAction: a part row inserted meanwhile is reused", async () => {
    const fake = failing({ "company_visit_note_recordings:insert": "duplicate key" }, { company_visit_notes: [{ ...mine }] });
    const from = fake.client.from;
    fake.client.from = (table: string) => {
      const b = from(table);
      if (table === "company_visit_note_recordings") {
        const insert = b.insert;
        b.insert = (p: unknown) => (fake.tables.company_visit_note_recordings.push({ id: PART, note_id: NOTE, take_id: TAKE, part: 1 }), insert(p));
      }
      return b;
    };
    const r = await recordingUploadAction("i1", NOTE, meta());
    expect(r).toEqual({ ok: true, value: { path: `${NOTE}/${PART}.m4a`, token: `tok-${NOTE}/${PART}.m4a` } });
    expect(fake.tables.company_visit_note_recordings).toHaveLength(1);
    expect(fake.storageCalls.some((c) => c.op === "remove")).toBe(false);
  });
});

describe("deleteRecordingTakeAction", () => {
  const withTake = () =>
    seed({
      company_visit_notes: [{ id: NOTE, company_id: "c1", trip_id: "t1", plan_item_id: "i1", content: doc, body_text: "", author_profile_id: "u1", author_email: null, author_name: "Daniel" }],
      company_visit_note_recordings: [
        { id: PART, note_id: NOTE, take_id: TAKE, part: 1, storage_path: `${NOTE}/${PART}.m4a` },
        { id: "p-b", note_id: NOTE, take_id: TAKE, part: 2, storage_path: `${NOTE}/p-b.m4a` },
        { id: "p-c", note_id: NOTE, take_id: OTHER_NOTE, part: 1, storage_path: `${NOTE}/p-c.m4a` },
      ],
    });

  it("removes the take's files, then its rows", async () => {
    const fake = withTake();
    expect(await deleteRecordingTakeAction(NOTE, TAKE)).toEqual({ ok: true });
    const remove = fake.storageCalls.find((c) => c.op === "remove");
    expect(remove).toMatchObject({ bucket: "visit-note-audio", args: [[`${NOTE}/${PART}.m4a`, `${NOTE}/p-b.m4a`]] });
    expect(fake.tables.company_visit_note_recordings.map((r) => r.id)).toEqual(["p-c"]);
  });

  it("keeps the rows when Storage fails", async () => {
    const fake = fakeAdmin(
      {
        company_visit_notes: [{ id: NOTE, company_id: "c1", trip_id: "t1", author_profile_id: "u1", author_email: null }],
        company_visit_note_recordings: [{ id: PART, note_id: NOTE, take_id: TAKE, storage_path: "x" }],
      },
      {},
      { "storage:remove": "down" },
    );
    h.admin = fake.client;
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await deleteRecordingTakeAction(NOTE, TAKE)).ok).toBe(false);
    err.mockRestore();
    expect(fake.tables.company_visit_note_recordings).toHaveLength(1);
  });

  it("is for the author only", async () => {
    const fake = seed({
      company_visit_notes: [{ id: NOTE, company_id: "c1", trip_id: "t1", plan_item_id: "i1", author_profile_id: "u2", author_email: null }],
      company_visit_note_recordings: [{ id: PART, note_id: NOTE, take_id: TAKE, storage_path: "x" }],
    });
    expect(await deleteRecordingTakeAction(NOTE, TAKE)).toEqual({ ok: false, error: "Only the author can change this note." });
    expect(writes(fake)).toEqual([]);
    expect(fake.storageCalls).toEqual([]);
  });
});
