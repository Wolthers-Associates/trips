import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({
  admin: null as unknown,
  viewer: null as unknown,
  access: null as unknown,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => h.viewer }));
vi.mock("@/lib/auth/client-access", () => ({
  normaliseEmail: (e: string) => e.trim().toLowerCase(),
  clientAccess: async () => h.access,
}));

import { deletePhotoAction, deleteVisitNoteAction, photoUploadsAction, saveVisitNoteAction, setTranscriptAction } from "./note-actions";

import type { FakeCall } from "@/test/fake-admin";
const writes = (calls: FakeCall[]) => calls.filter((c) => c.op !== "select");
const ownClientNote = {
  id: "n3", company_id: "c1", trip_id: "t1", plan_item_id: "i1", visit_day: "2027-07-07", visit_title: "Finca Sol",
  content: { type: "doc", content: [{ type: "paragraph" }] }, body_text: "mine", template: null, share_with_host: false,
  author_profile_id: null, author_email: "ann@x.com", author_name: "Ann", created_at: "a", updated_at: "a",
};

const staff = { kind: "staff", profileId: "u1", name: "Daniel", email: "d@w.com" };
const client = { kind: "client", userId: "x", email: "  Ann@X.com " };
const doc = (t: string) => ({ type: "doc", content: [{ type: "paragraph", content: t ? [{ type: "text", text: t }] : undefined }] });

function seed(failures: Record<string, string> = {}) {
  const fake = fakeAdmin(
    {
      trips: [{ id: "t1", access_code: "JOH-JUL27" }],
      trip_plan_items: [
        { id: "i1", trip_id: "t1", kind: "visit", company_id: "c1", day: "2027-07-07", title: "Finca Sol" },
        { id: "i2", trip_id: "t1", kind: "meal", company_id: null, day: "2027-07-07", title: "Lunch" },
      ],
      company_visit_notes: [
        { id: "n1", company_id: "c1", trip_id: "t1", plan_item_id: "i1", visit_day: "2027-07-07", visit_title: "Finca Sol", content: doc("old"), body_text: "old", template: "minutes", share_with_host: false, author_profile_id: "u1", author_email: null, author_name: "Daniel", created_at: "a", updated_at: "a" },
        { id: "n2", company_id: "c1", trip_id: "t1", plan_item_id: "i1", visit_day: "2027-07-07", visit_title: "Finca Sol", content: doc("theirs"), body_text: "theirs", template: null, share_with_host: false, author_profile_id: null, author_email: "bob@x.com", author_name: "Bob", created_at: "a", updated_at: "a" },
      ],
      company_visit_note_photos: [
        { id: "p1", note_id: "n2", storage_path: "n2/p1.jpg", transcript: null, transcript_status: "pending" },
        { id: "p2", note_id: "n1", storage_path: "n1/p2.jpg", transcript: null, transcript_status: "pending" },
      ],
    },
    {},
    failures,
  );
  h.admin = fake.client;
  return fake;
}

beforeEach(() => {
  h.viewer = staff;
  h.access = { tripIds: ["t1"], companyIds: [], name: "Ann Client" };
});

describe("saveVisitNoteAction: create", () => {
  it("saves a staff note with the visit's details", async () => {
    const fake = seed();
    const r = await saveVisitNoteAction("i1", { content: doc("Hello"), shareWithHost: true, template: "minutes" });
    expect(r.ok).toBe(true);
    const row = fake.tables.company_visit_notes.at(-1)!;
    expect(row).toMatchObject({
      company_id: "c1", trip_id: "t1", plan_item_id: "i1", visit_day: "2027-07-07", visit_title: "Finca Sol",
      body_text: "Hello", share_with_host: true, template: "minutes",
      author_profile_id: "u1", author_email: null, author_name: "Daniel",
    });
    expect(row.content).toEqual(doc("Hello"));
    expect(r.ok && r.value).toEqual({ noteId: row.id });
  });

  it("saves a client note with the normalised email and the clientAccess name", async () => {
    h.viewer = client;
    const fake = seed();
    await saveVisitNoteAction("i1", { content: doc("Hi"), shareWithHost: false });
    expect(fake.tables.company_visit_notes.at(-1)).toMatchObject({ author_email: "ann@x.com", author_profile_id: null, author_name: "Ann Client", template: null });
  });

  it("refuses a non-visit item", async () => {
    const fake = seed();
    expect(await saveVisitNoteAction("i2", { content: doc("x"), shareWithHost: false })).toEqual({ ok: false, error: "Notes are only for company visits." });
    expect(writes(fake.calls)).toEqual([]);
    expect(fake.tables.company_visit_notes).toHaveLength(2);
  });

  it("refuses the public and a client not on the trip", async () => {
    const fake = seed();
    const refused = { ok: false, error: "Sign in to write notes." };
    h.viewer = { kind: "public" };
    expect(await saveVisitNoteAction("i1", { content: doc("x"), shareWithHost: false })).toEqual(refused);
    h.viewer = client;
    h.access = { tripIds: ["other"], companyIds: [], name: "Ann" };
    expect(await saveVisitNoteAction("i1", { content: doc("x"), shareWithHost: false })).toEqual(refused);
    h.access = null; // no longer on any trip
    expect(await saveVisitNoteAction("i1", { content: doc("x"), shareWithHost: false })).toEqual(refused);
    expect(writes(fake.calls)).toEqual([]);
    expect(fake.tables.company_visit_notes).toHaveLength(2);
  });

  it("refuses empty text unless photos are expected", async () => {
    const fake = seed();
    expect(await saveVisitNoteAction("i1", { content: doc(""), shareWithHost: false })).toEqual({ ok: false, error: "Write something or add a photo." });
    expect(await saveVisitNoteAction("i1", { content: "junk", shareWithHost: false })).toEqual({ ok: false, error: "Write something or add a photo." });
    expect(fake.tables.company_visit_notes).toHaveLength(2);
    expect(writes(fake.calls)).toEqual([]);
    expect((await saveVisitNoteAction("i1", { content: doc(""), shareWithHost: false, expectPhotos: true })).ok).toBe(true);
  });

  it("refuses 20,001 characters and accepts 20,000", async () => {
    const fake = seed();
    expect(await saveVisitNoteAction("i1", { content: doc("a".repeat(20001)), shareWithHost: false })).toEqual({ ok: false, error: "Keep a note under 20,000 characters." });
    expect(writes(fake.calls)).toEqual([]);
    expect((await saveVisitNoteAction("i1", { content: doc("a".repeat(20000)), shareWithHost: false })).ok).toBe(true);
  });

  it("refuses a document of thousands of empty blocks", async () => {
    const fake = seed();
    const big = { type: "doc", content: Array.from({ length: 50_000 }, () => ({ type: "paragraph" })) };
    expect(await saveVisitNoteAction("i1", { content: big, shareWithHost: false, expectPhotos: true })).toEqual({ ok: false, error: "Keep a note under 20,000 characters." });
    expect(await saveVisitNoteAction("i1", { noteId: "n1", content: big, shareWithHost: false })).toEqual({ ok: false, error: "Keep a note under 20,000 characters." });
    expect(writes(fake.calls)).toEqual([]);
  });

  it("stores only a known template", async () => {
    const fake = seed();
    await saveVisitNoteAction("i1", { content: doc("a"), shareWithHost: false, template: "x".repeat(5000) });
    await saveVisitNoteAction("i1", { content: doc("a"), shareWithHost: false, template: "swot" });
    expect(fake.tables.company_visit_notes.slice(-2).map((n) => n.template)).toEqual([null, "swot"]);
  });

  it("reports a failed insert instead of success", async () => {
    seed({ "company_visit_notes:insert": "boom" });
    expect((await saveVisitNoteAction("i1", { content: doc("x"), shareWithHost: false })).ok).toBe(false);
  });
});

describe("saveVisitNoteAction: edit", () => {
  it("updates content, text, sharing and updated_at only", async () => {
    const fake = seed();
    const r = await saveVisitNoteAction("i1", { noteId: "n1", content: doc("new"), shareWithHost: true, template: "swot" });
    expect(r).toEqual({ ok: true, value: { noteId: "n1" } });
    const n = fake.tables.company_visit_notes[0];
    expect(n).toMatchObject({ body_text: "new", share_with_host: true, template: "minutes", author_profile_id: "u1", author_email: null, author_name: "Daniel", visit_title: "Finca Sol" });
    expect(n.updated_at).not.toBe("a");
  });

  it("refuses someone else's note", async () => {
    const fake = seed();
    expect(await saveVisitNoteAction("i1", { noteId: "n2", content: doc("x"), shareWithHost: false })).toEqual({ ok: false, error: "Only the author can change this note." });
    expect(writes(fake.calls)).toEqual([]);
    expect(fake.tables.company_visit_notes[1]).toMatchObject({ body_text: "theirs" });
  });

  it("refuses an edit whose note belongs to a different item", async () => {
    const fake = seed();
    fake.tables.trip_plan_items.push({ id: "i3", trip_id: "t1", kind: "visit", company_id: "c1", day: "2027-07-08", title: "Other" });
    expect(await saveVisitNoteAction("i3", { noteId: "n1", content: doc("x"), shareWithHost: false })).toEqual({ ok: false, error: "That note is no longer there. Reload the page." });
    expect(writes(fake.calls)).toEqual([]);
    expect(fake.tables.company_visit_notes[0]).toMatchObject({ body_text: "old" });
  });

  it("stops a client author who lost the trip or access from editing their own note", async () => {
    h.viewer = client;
    const fake = seed();
    fake.tables.company_visit_notes.push({ ...ownClientNote });
    const edit = () => saveVisitNoteAction("i1", { noteId: "n3", content: doc("changed"), shareWithHost: false });
    expect((await edit()).ok).toBe(true); // still on the trip: allowed
    fake.calls.length = 0;
    h.access = { tripIds: ["other"], companyIds: [], name: "Ann" };
    expect(await edit()).toEqual({ ok: false, error: "Sign in to write notes." });
    h.access = null;
    expect(await edit()).toEqual({ ok: false, error: "Sign in to write notes." });
    expect(writes(fake.calls)).toEqual([]);
    expect(fake.tables.company_visit_notes[2]).toMatchObject({ body_text: "changed" });
  });

  it("sets the template of a note first saved for its photos, when it has none", async () => {
    const fake = seed();
    fake.tables.company_visit_notes.push({ ...fake.tables.company_visit_notes[0], id: "n4", template: null });
    expect((await saveVisitNoteAction("i1", { noteId: "n4", content: doc("Strengths"), shareWithHost: false, template: "swot" })).ok).toBe(true);
    expect(fake.tables.company_visit_notes.find((n) => n.id === "n4")).toMatchObject({ template: "swot", body_text: "Strengths" });
  });

  it("never changes a stored template, and ignores an unknown or missing one", async () => {
    const fake = seed();
    fake.tables.company_visit_notes.push({ ...fake.tables.company_visit_notes[0], id: "n4", template: null });
    await saveVisitNoteAction("i1", { noteId: "n1", content: doc("a"), shareWithHost: false, template: "swot" });
    await saveVisitNoteAction("i1", { noteId: "n4", content: doc("b"), shareWithHost: false, template: "x".repeat(50) });
    await saveVisitNoteAction("i1", { noteId: "n4", content: doc("c"), shareWithHost: false, template: null });
    await saveVisitNoteAction("i1", { noteId: "n4", content: doc("d"), shareWithHost: false });
    expect(fake.tables.company_visit_notes.find((n) => n.id === "n1")?.template).toBe("minutes");
    expect(fake.tables.company_visit_notes.find((n) => n.id === "n4")?.template).toBeNull();
    const updates = fake.calls.filter((c) => c.table === "company_visit_notes" && c.op === "update");
    expect(updates).toHaveLength(4);
    for (const u of updates) expect(Object.keys(u.payload as object)).not.toContain("template");
  });

  it("allows empty text when the note has a photo, otherwise not", async () => {
    const fake = seed();
    expect((await saveVisitNoteAction("i1", { noteId: "n1", content: doc(""), shareWithHost: false })).ok).toBe(true);
    fake.tables.company_visit_note_photos = [];
    expect(await saveVisitNoteAction("i1", { noteId: "n1", content: doc(""), shareWithHost: false })).toEqual({ ok: false, error: "Write something or add a photo." });
  });
});

describe("deleteVisitNoteAction", () => {
  it("lets staff delete a client's note, removing the photo objects first", async () => {
    const fake = seed();
    expect(await deleteVisitNoteAction("n2")).toEqual({ ok: true });
    expect(fake.storageCalls).toEqual([{ bucket: "visit-note-photos", op: "remove", args: [["n2/p1.jpg"]] }]);
    expect(fake.tables.company_visit_notes.map((n) => n.id)).toEqual(["n1"]);
  });

  it("keeps the row when Storage fails", async () => {
    const fake = seed({ "storage:remove": "down" });
    expect((await deleteVisitNoteAction("n2")).ok).toBe(false);
    expect(fake.tables.company_visit_notes).toHaveLength(2);
  });

  it("stops a client deleting another's note", async () => {
    h.viewer = client;
    const fake = seed();
    expect(await deleteVisitNoteAction("n1")).toEqual({ ok: false, error: "Only the author can change this note." });
    expect(fake.storageCalls).toEqual([]);
    expect(writes(fake.calls)).toEqual([]);
    expect(fake.tables.company_visit_notes).toHaveLength(2);
  });

  it("stops a client author who lost the trip from deleting their own note", async () => {
    h.viewer = client;
    const fake = seed();
    fake.tables.company_visit_notes.push({ ...ownClientNote });
    fake.tables.company_visit_note_photos.push({ id: "p3", note_id: "n3", storage_path: "n3/p3.jpg" });
    h.access = { tripIds: ["other"], companyIds: [], name: "Ann" };
    expect((await deleteVisitNoteAction("n3")).ok).toBe(false);
    h.access = null;
    expect((await deleteVisitNoteAction("n3")).ok).toBe(false);
    expect(fake.storageCalls).toEqual([]);
    expect(writes(fake.calls)).toEqual([]);
    expect(fake.tables.company_visit_notes).toHaveLength(3);
  });

  it("makes no Storage call for a note without photos", async () => {
    const fake = seed();
    fake.tables.company_visit_note_photos = [];
    expect(await deleteVisitNoteAction("n1")).toEqual({ ok: true });
    expect(fake.storageCalls).toEqual([]);
  });
});

describe("setTranscriptAction", () => {
  it("trims and marks done", async () => {
    const fake = seed();
    expect(await setTranscriptAction("p2", "  typed up \n")).toEqual({ ok: true });
    expect(fake.tables.company_visit_note_photos[1]).toMatchObject({ transcript: "typed up", transcript_status: "done" });
  });
  it("marks empty text as empty", async () => {
    const fake = seed();
    await setTranscriptAction("p2", "   ");
    expect(fake.tables.company_visit_note_photos[1]).toMatchObject({ transcript: null, transcript_status: "empty" });
  });
  it("refuses over 20,000 characters and non-authors", async () => {
    seed();
    expect(await setTranscriptAction("p2", "a".repeat(20001))).toEqual({ ok: false, error: "Keep a note under 20,000 characters." });
    expect(await setTranscriptAction("p1", "x")).toEqual({ ok: false, error: "Only the author can change this note." });
    expect(h.admin && (h.admin as { from: unknown })).toBeTruthy();
  });
});

describe("photoUploadsAction", () => {
  const nine = () => Array.from({ length: 9 }, (_, i) => ({ id: `x${i}`, note_id: "n1", storage_path: `n1/x${i}.jpg`, sort: i, transcript: null, transcript_status: "done" }));

  it("refuses more than 10 in total, with no insert", async () => {
    const fake = seed();
    fake.tables.company_visit_note_photos.push(...nine());
    const r = await photoUploadsAction("n1", [{ width: 10, height: 10 }, { width: 10, height: 10 }]);
    expect(r).toEqual({ ok: false, error: "Up to 10 photos per note." });
    expect(writes(fake.calls)).toEqual([]);
  });

  it("inserts pending rows after the existing ones and signs one upload per photo", async () => {
    const fake = seed();
    fake.tables.company_visit_note_photos.length = 0;
    const r = await photoUploadsAction("n1", [{ width: 1999.6, height: 1500 }, { width: 800, height: 600 }]);
    expect(r.ok).toBe(true);
    const rows = fake.tables.company_visit_note_photos;
    expect(rows).toHaveLength(2);
    const value = (r as { value: { photoId: string; path: string; token: string }[] }).value;
    value.forEach((v, i) => {
      expect(v.path).toBe(`n1/${v.photoId}.jpg`);
      expect(rows[i]).toMatchObject({ id: v.photoId, note_id: "n1", storage_path: v.path, transcript_status: "pending", sort: i });
      expect(v.token).toBe(`tok-${v.path}`);
    });
    expect(rows[0]).toMatchObject({ width: 2000, height: 1500 });
    expect(fake.storageCalls.filter((c) => c.op === "createSignedUploadUrl")).toHaveLength(2);
  });

  it("continues sort after the note's existing photos", async () => {
    const fake = seed();
    fake.tables.company_visit_note_photos.length = 0;
    fake.tables.company_visit_note_photos.push(...nine().slice(0, 3));
    await photoUploadsAction("n1", [{ width: 5, height: 5 }]);
    expect(fake.tables.company_visit_note_photos[3]).toMatchObject({ sort: 3 });
  });

  it("returns [] without writes for an empty list", async () => {
    const fake = seed();
    expect(await photoUploadsAction("n1", [])).toEqual({ ok: true, value: [] });
    expect(fake.calls).toEqual([]);
  });

  it("refuses bad sizes", async () => {
    const fake = seed();
    expect((await photoUploadsAction("n1", [{ width: NaN, height: 10 }])).ok).toBe(false);
    expect((await photoUploadsAction("n1", [{ width: 0, height: 10 }])).ok).toBe(false);
    expect(writes(fake.calls)).toEqual([]);
  });

  it("refuses non-authors", async () => {
    const fake = seed();
    expect(await photoUploadsAction("n2", [{ width: 5, height: 5 }])).toEqual({ ok: false, error: "Only the author can change this note." });
    expect(writes(fake.calls)).toEqual([]);
  });

  it("removes the rows it inserted when signing fails", async () => {
    const fake = seed({ "storage:createSignedUploadUrl": "down" });
    const before = fake.tables.company_visit_note_photos.length;
    expect((await photoUploadsAction("n1", [{ width: 5, height: 5 }])).ok).toBe(false);
    expect(fake.tables.company_visit_note_photos).toHaveLength(before);
    const inserted = (fake.calls.find((c) => c.op === "insert")?.payload as { id: string }[]).map((r) => r.id);
    expect(fake.calls.find((c) => c.op === "delete")?.ins?.id).toEqual(inserted);
  });

  it("refuses a side above 10,000 px", async () => {
    const fake = seed();
    expect(await photoUploadsAction("n1", [{ width: 10001, height: 10 }])).toEqual({ ok: false, error: "That photo's size couldn't be read. Try another photo." });
    expect(writes(fake.calls)).toEqual([]);
  });
});

describe("deletePhotoAction", () => {
  it("removes the object, then the row", async () => {
    const fake = seed();
    expect(await deletePhotoAction("p2")).toEqual({ ok: true });
    expect(fake.storageCalls).toEqual([{ bucket: "visit-note-photos", op: "remove", args: [["n1/p2.jpg"]] }]);
    expect(fake.tables.company_visit_note_photos.map((p) => p.id)).toEqual(["p1"]);
  });

  it("leaves the row when Storage fails", async () => {
    const fake = seed({ "storage:remove": "down" });
    expect((await deletePhotoAction("p2")).ok).toBe(false);
    expect(fake.tables.company_visit_note_photos).toHaveLength(2);
  });

  it("is for the author only, even for staff", async () => {
    const fake = seed();
    expect(await deletePhotoAction("p1")).toEqual({ ok: false, error: "Only the author can change this note." });
    expect(fake.storageCalls).toEqual([]);
  });
});
