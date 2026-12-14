import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

import { revalidatePath } from "next/cache";
import { MESSAGES } from "./action-helpers";
import { createHash } from "node:crypto";
import { addCropEstimateAction, deletePhotoAction, deleteVisitNoteAction, photoUploadsAction, saveVisitNoteAction as saveAs, setTranscriptAction } from "./note-actions";

import type { FakeCall } from "@/test/fake-admin";
const writes = (calls: FakeCall[]) => calls.filter((c) => c.op !== "select");
const ownClientNote = {
  id: "n3", company_id: "c1", trip_id: "t1", plan_item_id: "i1", visit_day: "2027-07-07", visit_title: "Finca Sol",
  content: { type: "doc", content: [{ type: "paragraph" }] }, body_text: "mine", template: null, share_with_host: false,
  author_profile_id: null, author_email: "ann@x.com", author_name: "Ann", created_at: "a", updated_at: "a",
};

/** Whose notes these are on the device (draftOwnerOf), for whoever h.viewer is now. */
const ownerOf = (who: string) => createHash("sha256").update(who).digest("hex").slice(0, 16);
function ownerNow(): string {
  const v = h.viewer as { kind: string; profileId?: string; email?: string };
  return v.kind === "staff" ? ownerOf(`staff:${v.profileId}`) : ownerOf(`client:${(v.email ?? "").trim().toLowerCase()}`);
}
/** A save as the device makes it: with the signed-in person as the note's owner on the device. */
const saveVisitNoteAction = (itemId: string, input: Parameters<typeof saveAs>[1]) => saveAs(itemId, { owner: ownerNow(), ...input });

const ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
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
  vi.mocked(revalidatePath).mockClear();
});

// VisitNotes reloads its own list after every change; a re-rendered page in the action's response is wasted
// work and a bigger reply to lose on weak signal.
describe("note actions: no page re-render", () => {
  it("never revalidates the trip page", async () => {
    const fake = seed();
    expect((await saveVisitNoteAction("i1", { content: doc("new"), shareWithHost: false })).ok).toBe(true);
    expect((await saveVisitNoteAction("i1", { noteId: "n1", content: doc("edit"), shareWithHost: false })).ok).toBe(true);
    expect((await setTranscriptAction("p2", "typed")).ok).toBe(true);
    expect((await photoUploadsAction("n1", [{ width: 5, height: 5 }])).ok).toBe(true);
    expect((await deletePhotoAction("p2")).ok).toBe(true);
    expect((await deleteVisitNoteAction("n1")).ok).toBe(true);
    expect(revalidatePath).not.toHaveBeenCalled();
    // Nor is the trip's key read for it.
    expect(fake.calls.some((c) => c.table === "trips")).toBe(false);
  });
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
    expect(r.ok && r.value).toEqual({ noteId: row.id, updatedAt: row.updated_at });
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
    expect(await saveVisitNoteAction("i1", { content: doc(""), shareWithHost: false })).toEqual({ ok: false, error: "Write something, or add a photo or a recording." });
    expect(await saveVisitNoteAction("i1", { content: "junk", shareWithHost: false })).toEqual({ ok: false, error: "Write something, or add a photo or a recording." });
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

describe("saveVisitNoteAction: whose note it is on the device", () => {
  it("refuses a save whose owner isn't the one signed in (a tab left open as someone else), and writes nothing", async () => {
    const fake = seed();
    const refused = { ok: false, error: MESSAGES.NOT_THIS_PERSON };
    expect(await saveAs("i1", { owner: ownerOf("staff:u2"), content: doc("x"), shareWithHost: false })).toEqual(refused);
    expect(await saveAs("i1", { owner: ownerOf("staff:u2"), noteId: "n1", content: doc("x"), shareWithHost: false })).toEqual(refused);
    expect(await saveAs("i1", { content: doc("x"), shareWithHost: false })).toEqual(refused);
    expect(writes(fake.calls)).toEqual([]);
    expect(fake.tables.company_visit_notes).toHaveLength(2);
  });

  it("takes it from the person it belongs to, staff or client", async () => {
    seed();
    expect((await saveAs("i1", { owner: ownerOf("staff:u1"), content: doc("x"), shareWithHost: false })).ok).toBe(true);
    h.viewer = client;
    expect((await saveAs("i1", { owner: ownerOf("client:ann@x.com"), content: doc("x"), shareWithHost: false })).ok).toBe(true);
  });

  it("still asks for a sign-in first", async () => {
    seed();
    h.viewer = { kind: "public" };
    expect(await saveAs("i1", { owner: "x", content: doc("x"), shareWithHost: false })).toEqual({ ok: false, error: MESSAGES.SIGN_IN_FOR_NOTES });
  });
});

describe("saveVisitNoteAction: edit", () => {
  it("updates content, text, sharing and updated_at only", async () => {
    const fake = seed();
    const r = await saveVisitNoteAction("i1", { noteId: "n1", content: doc("new"), shareWithHost: true, template: "swot" });
    expect(r).toEqual({ ok: true, value: { noteId: "n1", updatedAt: fake.tables.company_visit_notes[0].updated_at } });
    const n = fake.tables.company_visit_notes[0];
    expect(n).toMatchObject({ body_text: "new", share_with_host: true, template: "swot", author_profile_id: "u1", author_email: null, author_name: "Daniel", visit_title: "Finca Sol" });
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

  it("ignores an unknown or missing template, leaving the stored one", async () => {
    const fake = seed();
    fake.tables.company_visit_notes.push({ ...fake.tables.company_visit_notes[0], id: "n4", template: null });
    await saveVisitNoteAction("i1", { noteId: "n1", content: doc("a"), shareWithHost: false, template: "x".repeat(50) });
    await saveVisitNoteAction("i1", { noteId: "n1", content: doc("a2"), shareWithHost: false, template: null });
    await saveVisitNoteAction("i1", { noteId: "n4", content: doc("b"), shareWithHost: false, template: "x".repeat(50) });
    await saveVisitNoteAction("i1", { noteId: "n4", content: doc("c"), shareWithHost: false, template: null });
    await saveVisitNoteAction("i1", { noteId: "n4", content: doc("d"), shareWithHost: false });
    expect(fake.tables.company_visit_notes.find((n) => n.id === "n1")?.template).toBe("minutes");
    expect(fake.tables.company_visit_notes.find((n) => n.id === "n4")?.template).toBeNull();
    const updates = fake.calls.filter((c) => c.table === "company_visit_notes" && c.op === "update");
    expect(updates).toHaveLength(5);
    for (const u of updates) expect(Object.keys(u.payload as object)).not.toContain("template");
  });

  it("a later template replaces the note's template", async () => {
    const fake = seed();
    expect((await saveVisitNoteAction("i1", { noteId: "n1", content: doc("a"), shareWithHost: false, template: "swot" })).ok).toBe(true);
    const update = fake.calls.find((c) => c.table === "company_visit_notes" && c.op === "update");
    expect(update?.payload).toMatchObject({ template: "swot" });
    expect(fake.tables.company_visit_notes[0].template).toBe("swot");
  });

  it("returns the note's new updatedAt on insert and on update", async () => {
    const fake = seed();
    const created = await saveVisitNoteAction("i1", { content: doc("new"), shareWithHost: false });
    const made = fake.tables.company_visit_notes.at(-1)!;
    expect(created.ok && created.value?.updatedAt).toBe(made.updated_at);
    expect(new Date(made.updated_at as string).toISOString()).toBe(made.updated_at);
    const edited = await saveVisitNoteAction("i1", { noteId: "n1", content: doc("edit"), shareWithHost: false });
    const row = fake.tables.company_visit_notes[0];
    expect(edited.ok && edited.value?.updatedAt).toBe(row.updated_at);
    expect(new Date(row.updated_at as string).toISOString()).toBe(row.updated_at);
  });

  describe("when the note changed on another device", () => {
    const base = "2026-12-20T10:00:00.000Z";
    const input = (extra: object) => ({ noteId: "n1", content: doc("mine"), shareWithHost: false, ...extra });

    it("refuses with NOTE_CHANGED_ELSEWHERE when baseUpdatedAt is older than the row's updated_at", async () => {
      const fake = seed();
      fake.tables.company_visit_notes[0].updated_at = "2026-12-20T10:00:05+00:00";
      expect(await saveVisitNoteAction("i1", input({ baseUpdatedAt: base }))).toEqual({ ok: false, error: MESSAGES.NOTE_CHANGED_ELSEWHERE });
      expect(writes(fake.calls)).toEqual([]);
    });

    it("accepts the same instant written two ways", async () => {
      const fake = seed();
      fake.tables.company_visit_notes[0].updated_at = "2026-12-20T10:00:00+00:00";
      expect((await saveVisitNoteAction("i1", input({ baseUpdatedAt: base }))).ok).toBe(true);
    });

    it("keepMine saves over a changed note", async () => {
      const fake = seed();
      fake.tables.company_visit_notes[0].updated_at = "2026-12-20T10:00:05+00:00";
      expect((await saveVisitNoteAction("i1", input({ baseUpdatedAt: base, keepMine: true }))).ok).toBe(true);
      expect(writes(fake.calls)).toHaveLength(1);
      expect(fake.tables.company_visit_notes[0].body_text).toBe("mine");
    });

    it("no baseUpdatedAt means no check", async () => {
      const fake = seed();
      fake.tables.company_visit_notes[0].updated_at = "2026-12-20T10:00:05+00:00";
      expect((await saveVisitNoteAction("i1", input({}))).ok).toBe(true);
      expect((await saveVisitNoteAction("i1", input({ baseUpdatedAt: null }))).ok).toBe(true);
      expect(writes(fake.calls)).toHaveLength(2);
    });

    it("takes a save the row already holds: its answer was lost, so the device's base is old", async () => {
      const fake = seed();
      const row = fake.tables.company_visit_notes[0];
      row.updated_at = "2026-12-20T10:00:05+00:00";
      // As jsonb gives it back: the keys in another order.
      row.content = { content: [{ content: [{ text: "mine", type: "text" }], type: "paragraph" }], type: "doc" };
      // Neither the type nor Share with host is compared.
      row.template = "swot";
      row.share_with_host = true;
      expect((await saveVisitNoteAction("i1", input({ baseUpdatedAt: base }))).ok).toBe(true);
      expect(writes(fake.calls)).toHaveLength(1);
    });

    it("takes a save when the row holds the earlier try whose answer never came, cleaned as any document is", async () => {
      const fake = seed();
      const row = fake.tables.company_visit_notes[0];
      row.updated_at = "2026-12-20T10:00:05+00:00";
      row.content = doc("first try");
      const earlier = { type: "doc", content: [{ type: "paragraph", junk: true, content: [{ type: "text", text: "first try", marks: [{ type: "nope" }] }] }] };
      expect((await saveVisitNoteAction("i1", input({ baseUpdatedAt: base, unanswered: earlier }))).ok).toBe(true);
      expect(row.body_text).toBe("mine");
      expect(row.content).toEqual(doc("mine"));
    });

    it("still refuses when the row holds neither: someone else changed it", async () => {
      const fake = seed();
      const row = fake.tables.company_visit_notes[0];
      row.updated_at = "2026-12-20T10:00:05+00:00";
      row.content = doc("theirs");
      expect(await saveVisitNoteAction("i1", input({ baseUpdatedAt: base, unanswered: doc("first try") }))).toEqual({ ok: false, error: MESSAGES.NOTE_CHANGED_ELSEWHERE });
      expect(await saveVisitNoteAction("i1", input({ baseUpdatedAt: base, unanswered: "junk" }))).toEqual({ ok: false, error: MESSAGES.NOTE_CHANGED_ELSEWHERE });
      expect(writes(fake.calls)).toEqual([]);
    });

    it("checks authorship before it looks at what the row holds", async () => {
      const fake = seed();
      const row = fake.tables.company_visit_notes[1];
      row.updated_at = "2026-12-20T10:00:05+00:00";
      expect(await saveVisitNoteAction("i1", { noteId: "n2", content: doc("theirs"), shareWithHost: false, baseUpdatedAt: base, unanswered: doc("theirs") })).toEqual({ ok: false, error: MESSAGES.NOT_NOTE_AUTHOR });
      expect(writes(fake.calls)).toEqual([]);
    });

    it("still checks authorship before the conflict", async () => {
      const fake = seed();
      fake.tables.company_visit_notes[1].updated_at = "2026-12-20T10:00:05+00:00";
      expect(await saveVisitNoteAction("i1", { noteId: "n2", content: doc("x"), shareWithHost: false, baseUpdatedAt: base })).toEqual({ ok: false, error: MESSAGES.NOT_NOTE_AUTHOR });
    });
  });

  it("allows empty text when the note has a photo, otherwise not", async () => {
    const fake = seed();
    expect((await saveVisitNoteAction("i1", { noteId: "n1", content: doc(""), shareWithHost: false })).ok).toBe(true);
    fake.tables.company_visit_note_photos = [];
    expect(await saveVisitNoteAction("i1", { noteId: "n1", content: doc(""), shareWithHost: false })).toEqual({ ok: false, error: "Write something, or add a photo or a recording." });
  });
});

describe("deleteVisitNoteAction", () => {
  it("lets staff delete a client's note, removing the photo objects first", async () => {
    const fake = seed();
    expect(await deleteVisitNoteAction("n2")).toEqual({ ok: true });
    expect(fake.storageCalls).toEqual([{ bucket: "visit-note-photos", op: "remove", args: [["n2/p1.jpg", "n2/p1.thumb.jpg"]] }]);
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

  type Slot = { photoId: string; path: string; token: string; thumb: { path: string; token: string } | null };

  it("inserts pending rows after the existing ones and signs an upload for each photo and its thumbnail", async () => {
    const fake = seed();
    fake.tables.company_visit_note_photos.length = 0;
    const r = await photoUploadsAction("n1", [{ width: 1999.6, height: 1500 }, { width: 800, height: 600 }]);
    expect(r.ok).toBe(true);
    const rows = fake.tables.company_visit_note_photos;
    expect(rows).toHaveLength(2);
    const value = (r as { value: Slot[] }).value;
    value.forEach((v, i) => {
      expect(v.path).toBe(`n1/${v.photoId}.jpg`);
      expect(rows[i]).toMatchObject({ id: v.photoId, note_id: "n1", storage_path: v.path, transcript_status: "pending", sort: i });
      expect(v.token).toBe(`tok-${v.path}`);
      // Beside the photo, in the same private bucket; no row of its own.
      expect(v.thumb).toEqual({ path: `n1/${v.photoId}.thumb.jpg`, token: `tok-n1/${v.photoId}.thumb.jpg` });
    });
    expect(rows[0]).toMatchObject({ width: 2000, height: 1500 });
    expect(fake.storageCalls.filter((c) => c.op === "createSignedUploadUrl").map((c) => c.args[0])).toEqual(
      value.flatMap((v) => [v.path, v.thumb!.path]),
    );
  });

  it("still gives the photo's slot when the thumbnail's can't be signed", async () => {
    const fake = seed();
    const storage = fake.client.storage;
    h.admin = {
      ...fake.client,
      storage: {
        from: (bucket: string) => ({
          ...storage.from(bucket),
          createSignedUploadUrl: async (path: string) =>
            path.endsWith(".thumb.jpg") ? { data: null, error: { message: "down" } } : storage.from(bucket).createSignedUploadUrl(path),
        }),
      },
    };
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await photoUploadsAction("n1", [{ width: 5, height: 5 }]);
    expect(r.ok).toBe(true);
    const [slot] = (r as { value: Slot[] }).value;
    expect(slot).toMatchObject({ path: `n1/${slot.photoId}.jpg`, token: `tok-n1/${slot.photoId}.jpg`, thumb: null });
    expect(fake.tables.company_visit_note_photos.some((p) => p.id === slot.photoId)).toBe(true);
    err.mockRestore();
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
    expect(fake.storageCalls).toEqual([{ bucket: "visit-note-photos", op: "remove", args: [["n1/p2.jpg", "n1/p2.thumb.jpg"]] }]);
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

describe("addCropEstimateAction", () => {
  const GENERIC = "Something went wrong. Try again, or reload the page.";
  const cropNote = (id: string, extra: Record<string, unknown> = {}) => ({
    id, company_id: "c9", trip_id: "t9", plan_item_id: "i9", visit_day: "2026-12-10", visit_title: "Cooxupé Santos",
    content: doc("Region: Sul de Minas"), body_text: "Region: Sul de Minas", template: "crop-report", share_with_host: false,
    // A client wrote it: staff still send the figures in it.
    author_profile_id: null, author_email: "ann@x.com", author_name: "Ann", created_at: "a", updated_at: "a", crop_estimate_id: null,
    ...extra,
  });

  function cropSeed(sources: Record<string, unknown>[] = [{ id: "src9", name: "Cooxupé", kind: "company", company_id: "c9" }], failures: Record<string, string> = {}) {
    const fake = fakeAdmin(
      {
        trips: [{ id: "t9", access_code: "RIC-DEC26" }],
        companies: [{ id: "c9", name: "Cooxupé Santos Armazéns Ltda", fantasy_name: "Cooxupé Santos", city: "Santos", person_type: "J" }],
        // The visit moved to the 14th after the note was written (visit_day 10th): the visit's day counts.
        trip_plan_items: [
          { id: "i9", trip_id: "t9", kind: "visit", company_id: "c9", day: "2026-12-14", title: "Cooxupé Santos" },
          { id: "i8", trip_id: "t9", kind: "meal", company_id: null, day: "2026-12-14", title: "Lunch" },
        ],
        company_visit_notes: [cropNote("n9"), cropNote("n8", { plan_item_id: null }), cropNote("n7", { plan_item_id: "i8" })],
        bi_estimate_sources: sources,
        bi_crop_estimates: [],
      },
      {},
      failures,
    );
    h.admin = fake.client;
    return fake;
  }
  const estimateWrites = (calls: FakeCall[]) => calls.filter((c) => c.table === "bi_crop_estimates" && c.op !== "select");

  // The visit (14 Dec) is today unless a test says otherwise.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());
  const noteRow = (fake: ReturnType<typeof cropSeed>, id: string) => fake.tables.company_visit_notes.find((n) => n.id === id)!;

  it("inserts exactly one estimate as sys's own Add estimate does, and links it to the note", async () => {
    const fake = cropSeed();
    const r = await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: 1.1 });
    expect(r.ok).toBe(true);
    expect(estimateWrites(fake.calls).map((c) => [c.op, c.payload])).toEqual([
      [
        "insert",
        {
          crop: "26/27",
          source_id: "src9",
          arabica: 4.2,
          conilon: 1.1,
          given_on: "2026-12-14",
          origin: "call",
          note: "Given on the visit of 14 Dec 2026, trip RIC-DEC26",
          entered_by: "u1",
          in_stats: true,
        },
      ],
    ]);
    const estimate = fake.tables.bi_crop_estimates[0];
    expect(noteRow(fake, "n9").crop_estimate_id).toBe(estimate.id);
    const link = fake.calls.find((c) => c.table === "company_visit_notes" && c.op === "update");
    expect(link).toMatchObject({ payload: { crop_estimate_id: estimate.id }, filters: ["id=n9", "crop_estimate_id is null"] });
    expect(r.ok && typeof r.value?.addedAt).toBe("string");
    // Nothing else is written: no source is created, no other note touched.
    expect(writes(fake.calls).map((c) => `${c.table}:${c.op}`)).toEqual(["bi_crop_estimates:insert", "company_visit_notes:update"]);
    // The box shows what went and the list reloads itself: no page re-render.
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("takes the next crop and a single figure, rounded to sys's three decimals", async () => {
    const fake = cropSeed();
    expect((await addCropEstimateAction("n9", { crop: "27/28", arabica: null, conilon: 18.23456 })).ok).toBe(true);
    expect(fake.calls.find((c) => c.table === "bi_crop_estimates")?.payload).toMatchObject({ crop: "27/28", arabica: null, conilon: 18.235 });
  });

  it("refuses a visit two days ahead, as sys refuses a future date, and inserts nothing", async () => {
    vi.setSystemTime(new Date("2026-12-12T15:00:00Z"));
    const fake = cropSeed();
    expect(await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual({
      ok: false,
      error: "Add the estimate on the day of the visit or after.",
    });
    expect(writes(fake.calls)).toEqual([]);
    expect(fake.tables.bi_crop_estimates).toEqual([]);
  });

  it("accepts tomorrow's visit (staff in Brazil can be a day ahead of UTC)", async () => {
    vi.setSystemTime(new Date("2026-12-13T15:00:00Z"));
    const fake = cropSeed();
    expect((await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: null })).ok).toBe(true);
    expect(fake.tables.bi_crop_estimates).toHaveLength(1);
  });

  it("is for staff only", async () => {
    const fake = cropSeed();
    const refused = { ok: false, error: "Only signed-in Wolthers staff can change the plan." };
    h.viewer = client;
    expect(await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual(refused);
    h.viewer = { kind: "public" };
    expect(await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual(refused);
    expect(writes(fake.calls)).toEqual([]);
  });

  it("needs at least one figure", async () => {
    const fake = cropSeed();
    expect(await addCropEstimateAction("n9", { crop: "26/27", arabica: null, conilon: null })).toEqual({ ok: false, error: "Give arabica, conilon or both." });
    expect(writes(fake.calls)).toEqual([]);
  });

  it.each([150, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, 149.9996, 0.0004, "4"])("refuses %s as a figure", async (bad) => {
    const fake = cropSeed();
    const input = { crop: "26/27", arabica: bad as number, conilon: null };
    expect(await addCropEstimateAction("n9", input)).toEqual({ ok: false, error: "Figures are million bags, between 0 and 150." });
    expect(await addCropEstimateAction("n9", { ...input, arabica: 4, conilon: bad as number })).toEqual({ ok: false, error: "Figures are million bags, between 0 and 150." });
    expect(writes(fake.calls)).toEqual([]);
  });

  it.each(["25/26", "28/29", "", "26-27"])("refuses the crop %j: only the visit's crop or the next", async (crop) => {
    const fake = cropSeed();
    expect(await addCropEstimateAction("n9", { crop, arabica: 4.2, conilon: null })).toEqual({ ok: false, error: "Pick this crop or the next." });
    expect(writes(fake.calls)).toEqual([]);
  });

  it("says the company isn't an estimate source when no office has one, and inserts nothing", async () => {
    const fake = cropSeed([{ id: "src-x", name: "Someone else", kind: "company", company_id: "cx" }]);
    expect(await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual({
      ok: false,
      error: "Cooxupé Santos isn't an estimate source in sys yet. The figures stay in this note.",
    });
    expect(writes(fake.calls)).toEqual([]);
    expect(fake.tables.bi_estimate_sources).toHaveLength(1);
  });

  it("adds once: a second add on the same note is refused", async () => {
    const fake = cropSeed();
    expect((await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: null })).ok).toBe(true);
    expect(await addCropEstimateAction("n9", { crop: "27/28", arabica: 5, conilon: null })).toEqual({ ok: false, error: "Already added. Correct it in sys." });
    expect(fake.tables.bi_crop_estimates).toHaveLength(1);
  });

  it("takes back its estimate when another add linked the note first (a double tap)", async () => {
    const fake = cropSeed();
    // The other tap wins between this one's note read and its link.
    const from = fake.client.from;
    let raced = false;
    h.admin = {
      ...fake.client,
      from: (table: string) => {
        if (table === "bi_crop_estimates" && !raced) {
          raced = true;
          noteRow(fake, "n9").crop_estimate_id = "est-first";
        }
        return from(table);
      },
    };
    expect(await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual({ ok: false, error: "Already added. Correct it in sys." });
    const [insert, remove] = estimateWrites(fake.calls);
    expect(insert.op).toBe("insert");
    expect(remove).toMatchObject({ op: "delete", filters: ["id=bi_crop_estimates-1"] });
    expect(fake.tables.bi_crop_estimates).toEqual([]);
    expect(noteRow(fake, "n9").crop_estimate_id).toBe("est-first");
  });

  it("reports a failure, not success, when the lost race's estimate can't be taken back", async () => {
    const fake = cropSeed(undefined, { "bi_crop_estimates:delete": "down" });
    const from = fake.client.from;
    h.admin = {
      ...fake.client,
      from: (table: string) => {
        if (table === "bi_crop_estimates") noteRow(fake, "n9").crop_estimate_id ??= "est-first";
        return from(table);
      },
    };
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual({ ok: false, error: GENERIC });
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("takes back its estimate and fails when the note can't be linked", async () => {
    const fake = cropSeed(undefined, { "company_visit_notes:update": "down" });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual({ ok: false, error: GENERIC });
    expect(fake.tables.bi_crop_estimates).toEqual([]);
    expect(noteRow(fake, "n9").crop_estimate_id).toBeNull();
    err.mockRestore();
  });

  it("fails without touching the note when the estimate can't be inserted", async () => {
    const fake = cropSeed(undefined, { "bi_crop_estimates:insert": "check violation" });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await addCropEstimateAction("n9", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual({ ok: false, error: GENERIC });
    expect(writes(fake.calls).map((c) => `${c.table}:${c.op}`)).toEqual(["bi_crop_estimates:insert"]);
    expect(noteRow(fake, "n9").crop_estimate_id).toBeNull();
    err.mockRestore();
  });

  it("is only for a note on a company visit", async () => {
    const fake = cropSeed();
    const refused = { ok: false, error: "Notes are only for company visits." };
    expect(await addCropEstimateAction("n8", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual(refused);
    expect(await addCropEstimateAction("n7", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual(refused);
    expect(await addCropEstimateAction("nope", { crop: "26/27", arabica: 4.2, conilon: null })).toEqual({ ok: false, error: "That note is no longer there. Reload the page." });
    expect(writes(fake.calls)).toEqual([]);
  });
});

describe("notes with an id chosen on the phone", () => {
  const NEW_ID = "66666666-6666-4666-8666-666666666666";
  const recNote = (over: Record<string, unknown> = {}) => ({
    id: NEW_ID, company_id: "c1", trip_id: "t1", plan_item_id: "i1", visit_day: "2027-07-07", visit_title: "Finca Sol",
    content: doc(""), body_text: "", template: null, share_with_host: false, author_profile_id: "u1", author_email: null, author_name: "Daniel",
    created_at: "a", updated_at: "a", ...over,
  });

  it("saveVisitNoteAction with newId creates the note with that id", async () => {
    const fake = seed();
    expect(await saveVisitNoteAction("i1", { newId: NEW_ID, content: doc("Hello"), shareWithHost: false })).toEqual({ ok: true, value: { noteId: NEW_ID, updatedAt: expect.stringMatching(ISO) } });
    expect(fake.tables.company_visit_notes.at(-1)).toMatchObject({ id: NEW_ID, body_text: "Hello", plan_item_id: "i1" });
  });

  it("saveVisitNoteAction with newId updates the note recordings created", async () => {
    const fake = seed();
    fake.tables.company_visit_notes.push(recNote());
    fake.calls.length = 0;
    expect(await saveVisitNoteAction("i1", { newId: NEW_ID, content: doc("Typed later"), shareWithHost: true, template: "swot" })).toEqual({ ok: true, value: { noteId: NEW_ID, updatedAt: expect.stringMatching(ISO) } });
    expect(writes(fake.calls).map((c) => c.op)).toEqual(["update"]);
    expect(fake.tables.company_visit_notes.filter((n) => n.id === NEW_ID)).toHaveLength(1);
    expect(fake.tables.company_visit_notes.at(-1)).toMatchObject({ body_text: "Typed later", share_with_host: true, template: "swot" });
  });

  it("saveVisitNoteAction with newId refuses another visit's note, and someone else's", async () => {
    const fake = seed();
    fake.tables.company_visit_notes.push(recNote({ plan_item_id: "i3" }));
    expect(await saveVisitNoteAction("i1", { newId: NEW_ID, content: doc("x"), shareWithHost: false })).toEqual({ ok: false, error: "That note is no longer there. Reload the page." });
    fake.tables.company_visit_notes.at(-1)!.plan_item_id = "i1";
    fake.tables.company_visit_notes.at(-1)!.author_profile_id = "u2";
    expect(await saveVisitNoteAction("i1", { newId: NEW_ID, content: doc("x"), shareWithHost: false })).toEqual({ ok: false, error: "Only the author can change this note." });
    expect(writes(fake.calls)).toEqual([]);
  });

  it("refuses a newId that isn't a UUID", async () => {
    const fake = seed();
    expect((await saveVisitNoteAction("i1", { newId: "nope", content: doc("x"), shareWithHost: false })).ok).toBe(false);
    expect(writes(fake.calls)).toEqual([]);
  });

  it("saving an empty note is allowed when it has recordings", async () => {
    const fake = seed();
    fake.tables.company_visit_notes.push(recNote());
    expect(await saveVisitNoteAction("i1", { newId: NEW_ID, content: doc(""), shareWithHost: false })).toMatchObject({ ok: false });
    fake.tables.company_visit_note_recordings = [{ id: "r1", note_id: NEW_ID, storage_path: `${NEW_ID}/r1.m4a` }];
    expect(await saveVisitNoteAction("i1", { noteId: NEW_ID, content: doc(""), shareWithHost: false })).toEqual({ ok: true, value: { noteId: NEW_ID, updatedAt: expect.stringMatching(ISO) } });
  });

  it("a note with no text and nothing left on it (its only take removed) takes a first photo, as a new note does", async () => {
    const fake = seed();
    fake.tables.company_visit_notes.push(recNote());
    fake.calls.length = 0;
    expect(await saveVisitNoteAction("i1", { newId: NEW_ID, content: doc(""), shareWithHost: false, expectPhotos: true })).toEqual({ ok: true, value: { noteId: NEW_ID, updatedAt: expect.stringMatching(ISO) } });
    expect(await saveVisitNoteAction("i1", { noteId: NEW_ID, content: doc(""), shareWithHost: false, expectPhotos: true })).toEqual({ ok: true, value: { noteId: NEW_ID, updatedAt: expect.stringMatching(ISO) } });
    expect(writes(fake.calls).map((c) => c.op)).toEqual(["update", "update"]);
    // Without a photo coming it is still empty.
    expect(await saveVisitNoteAction("i1", { noteId: NEW_ID, content: doc(""), shareWithHost: false })).toEqual({ ok: false, error: "Write something, or add a photo or a recording." });
  });

  it("deleteVisitNoteAction removes recordings from Storage too", async () => {
    const fake = seed();
    fake.tables.company_visit_note_recordings = [
      { id: "r1", note_id: "n1", storage_path: "n1/r1.m4a" },
      { id: "r2", note_id: "n1", storage_path: "n1/r2.webm" },
      { id: "r3", note_id: "n2", storage_path: "n2/r3.m4a" },
    ];
    expect(await deleteVisitNoteAction("n1")).toEqual({ ok: true });
    expect(fake.storageCalls).toContainEqual({ bucket: "visit-note-audio", op: "remove", args: [["n1/r1.m4a", "n1/r2.webm"]] });
    expect(fake.tables.company_visit_notes.map((n) => n.id)).toEqual(["n2"]);
  });

  it("deleteVisitNoteAction keeps the note when audio removal fails", async () => {
    const fake = seed({ "storage:remove": "down" });
    fake.tables.company_visit_note_photos = [];
    fake.tables.company_visit_note_recordings = [{ id: "r1", note_id: "n1", storage_path: "n1/r1.m4a" }];
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await deleteVisitNoteAction("n1")).ok).toBe(false);
    err.mockRestore();
    expect(fake.tables.company_visit_notes).toHaveLength(2);
  });
});

// Meeting notes on a trip's day (meeting-notes-on-trips design): staff only, Wolthers only unless shared with the trip.
describe("meeting notes", () => {
  const TRIP = "5b0c7e1e-2a7c-4c1e-9f1a-1c2d3e4f5a6b";
  const NOTE = "8f3e2d1c-0b9a-4c8d-9e7f-6a5b4c3d2e1f";
  const CO = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
  const DAY = "2027-07-07";
  const anchor = `meeting:${TRIP}:${DAY}`;
  const meetingRow = (o: Record<string, unknown> = {}) => ({
    id: NOTE, kind: "meeting", audience: "staff", company_id: null, trip_id: TRIP, plan_item_id: null, visit_day: DAY, visit_title: "",
    content: doc("old"), body_text: "old", template: null, share_with_host: false, author_profile_id: "u1", author_email: null,
    author_name: "Daniel", created_at: "a", updated_at: "a", ...o,
  });
  function seedMeetings(notes: Record<string, unknown>[] = []) {
    const fake = fakeAdmin({
      trips: [{ id: TRIP, access_code: "RIC-DEC26" }],
      companies: [{ id: CO, name: "Nestlé Brasil Ltda", fantasy_name: "Nestlé" }],
      trip_plan_items: [],
      company_visit_notes: notes,
      company_visit_note_photos: [],
      company_visit_note_recordings: [],
    });
    h.admin = fake.client;
    return fake;
  }

  it("staff save a new one: on the trip's day, no visit, Wolthers only, with its title and company", async () => {
    const fake = seedMeetings();
    const r = await saveVisitNoteAction(anchor, { newId: NOTE, content: doc("Pricing strategy"), shareWithHost: false, meeting: { title: "  Car to   Varginha ", companyId: CO } });
    expect(r).toEqual({ ok: true, value: { noteId: NOTE, updatedAt: expect.stringMatching(ISO) } });
    expect(fake.tables.company_visit_notes.at(-1)).toMatchObject({
      id: NOTE, kind: "meeting", audience: "staff", trip_id: TRIP, plan_item_id: null, visit_day: DAY, visit_title: "Car to Varginha",
      company_id: CO, share_with_host: false, body_text: "Pricing strategy", author_profile_id: "u1", author_name: "Daniel",
    });
  });

  it("shared with the trip is audience trip, never share with host; no company and no title are fine", async () => {
    const fake = seedMeetings();
    expect((await saveVisitNoteAction(anchor, { newId: NOTE, content: doc("Dinner"), shareWithHost: true, meeting: { title: "", companyId: null } })).ok).toBe(true);
    expect(fake.tables.company_visit_notes.at(-1)).toMatchObject({ audience: "trip", share_with_host: false, company_id: null, visit_title: "" });
  });

  it("an update sets who reads it, the title and the company, and nothing of a visit", async () => {
    const fake = seedMeetings([meetingRow()]);
    const r = await saveVisitNoteAction(anchor, { noteId: NOTE, content: doc("new"), shareWithHost: true, meeting: { title: "Dinner", companyId: CO } });
    expect(r.ok).toBe(true);
    const update = writes(fake.calls).find((c) => c.op === "update")!;
    expect(Object.keys(update.payload as object).sort()).toEqual(["audience", "body_text", "company_id", "content", "updated_at", "visit_title"]);
    expect(update.payload).toMatchObject({ audience: "trip", visit_title: "Dinner", company_id: CO });
  });

  it("a company sys doesn't have is dropped, and the note is still saved", async () => {
    const fake = seedMeetings();
    const r = await saveVisitNoteAction(anchor, { newId: NOTE, content: doc("x"), shareWithHost: false, meeting: { title: "x", companyId: "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f" } });
    expect(r.ok).toBe(true);
    expect(fake.tables.company_visit_notes.at(-1)).toMatchObject({ company_id: null });
  });

  it("clients can't write one, even on their own trip", async () => {
    const fake = seedMeetings();
    h.viewer = client;
    h.access = { tripIds: [TRIP], companyIds: [], name: "Ann Client" };
    expect(await saveVisitNoteAction(anchor, { newId: NOTE, content: doc("x"), shareWithHost: false })).toEqual({ ok: false, error: MESSAGES.SIGN_IN_FOR_NOTES });
    expect(writes(fake.calls)).toEqual([]);
  });

  it("a note of another day, or a visit note, is not this day's meeting note", async () => {
    seedMeetings([meetingRow({ visit_day: "2027-07-08" })]);
    expect(await saveVisitNoteAction(anchor, { noteId: NOTE, content: doc("x"), shareWithHost: false })).toEqual({ ok: false, error: MESSAGES.NOTE_NOT_FOUND });
    seedMeetings([meetingRow({ kind: "visit", plan_item_id: "i1" })]);
    expect(await saveVisitNoteAction(anchor, { noteId: NOTE, content: doc("x"), shareWithHost: false })).toEqual({ ok: false, error: MESSAGES.NOTE_NOT_FOUND });
  });

  it("a trip that's gone, a bad day or a bad anchor is ITEM_NOT_FOUND", async () => {
    seedMeetings();
    for (const a of [`meeting:${CO}:${DAY}`, `meeting:${TRIP}:2027-02-30`, `meeting:nope:${DAY}`]) {
      expect(await saveVisitNoteAction(a, { newId: NOTE, content: doc("x"), shareWithHost: false })).toEqual({ ok: false, error: MESSAGES.ITEM_NOT_FOUND });
    }
  });
});
