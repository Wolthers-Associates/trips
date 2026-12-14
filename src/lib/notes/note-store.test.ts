// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { editDraftKey, newNoteDraftKey } from "./draft-keys";
import { adoptDraft, clearSavedNotes, dropStoredNote, keepNote, markAnswered, markSending, notesOnDevice, settleNote, storedNote, storedNotes, subscribeNoteStore, type StoredNote } from "./note-store";
import type { NoteDoc } from "./types";

const OWNER = "aaaaaaaaaaaaaaaa";
const NOTE_A = "11111111-1111-4111-8111-111111111111";
const NOTE_B = "22222222-2222-4222-8222-222222222222";
const doc = (text: string): NoteDoc => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const note = (o: Partial<StoredNote> = {}): StoredNote => ({
  owner: OWNER, itemId: "i1", noteId: NOTE_A, doc: doc("hello"), template: null, shareWithHost: false,
  isNew: true, baseUpdatedAt: null, dirty: true, changedAt: 1_000, ...o,
});
// An old draft is seeded as the old code wrote it: nothing writes drafts any more.
const seed = (key: string | null, value: unknown) => localStorage.setItem(key!, JSON.stringify(value));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
});

describe("note store", () => {
  it("keeps a note and reads it back by owner and id", async () => {
    expect(await keepNote(note())).toBe(true);
    expect(await storedNote(OWNER, NOTE_A)).toEqual(note());
  });

  it("never returns another owner's note", async () => {
    await keepNote(note());
    expect(await storedNote("bbbbbbbbbbbbbbbb", NOTE_A)).toBeNull();
    expect(await storedNotes("bbbbbbbbbbbbbbbb")).toEqual([]);
  });

  it("cleans what it reads, and treats an entry whose doc isn't a doc as missing", async () => {
    const withScript = { type: "doc", content: [{ type: "script" }, { type: "paragraph", content: [{ type: "text", text: "ok" }] }] } as unknown as NoteDoc;
    await keepNote(note({ doc: withScript }));
    await keepNote(note({ noteId: NOTE_B, doc: "nope" as unknown as NoteDoc }));
    const got = await storedNote(OWNER, NOTE_A);
    expect(JSON.stringify(got?.doc)).not.toContain("script");
    expect(JSON.stringify(got?.doc)).toContain("ok");
    expect(await storedNote(OWNER, NOTE_B)).toBeNull();
    expect((await storedNotes(OWNER)).map((n) => n.noteId)).toEqual([NOTE_A]);
  });

  it("filters by itemId and by dirty", async () => {
    await keepNote(note({ noteId: NOTE_A, itemId: "i1", dirty: true }));
    await keepNote(note({ noteId: NOTE_B, itemId: "i2", dirty: false }));
    expect((await storedNotes(OWNER)).length).toBe(2);
    expect((await storedNotes(OWNER, { itemId: "i2" })).map((n) => n.noteId)).toEqual([NOTE_B]);
    expect((await storedNotes(OWNER, { dirty: true })).map((n) => n.noteId)).toEqual([NOTE_A]);
    expect((await storedNotes(OWNER, { dirty: false })).map((n) => n.noteId)).toEqual([NOTE_B]);
  });

  it("dropStoredNote removes one note", async () => {
    await keepNote(note());
    await dropStoredNote(OWNER, NOTE_A);
    expect(await storedNote(OWNER, NOTE_A)).toBeNull();
  });

  it("clearSavedNotes drops clean copies and keeps dirty ones", async () => {
    await keepNote(note({ noteId: NOTE_A, dirty: true }));
    await keepNote(note({ noteId: NOTE_B, dirty: false }));
    await keepNote(note({ owner: "bbbbbbbbbbbbbbbb", noteId: NOTE_B, dirty: false }));
    await clearSavedNotes();
    expect(await storedNote(OWNER, NOTE_A)).not.toBeNull();
    expect(await storedNote(OWNER, NOTE_B)).toBeNull();
    expect(await storedNote("bbbbbbbbbbbbbbbb", NOTE_B)).toBeNull();
  });

  it("notesOnDevice counts everyone's unsent notes with something in them, as the Notes section does", async () => {
    expect(await notesOnDevice()).toBe(0);
    await keepNote(note({ noteId: NOTE_A, dirty: true }));
    await keepNote(note({ noteId: NOTE_B, dirty: false })); // uploaded
    await keepNote(note({ owner: "bbbbbbbbbbbbbbbb", noteId: NOTE_A, dirty: true })); // someone else's, still waiting
    // A blank copy kept only so its recordings' note keeps its id: nothing to lose.
    await keepNote(note({ owner: "bbbbbbbbbbbbbbbb", noteId: NOTE_B, dirty: true, doc: { type: "doc", content: [{ type: "paragraph" }] } }));
    expect(await notesOnDevice()).toBe(2);
    globalThis.indexedDB = undefined as unknown as IDBFactory;
    expect(await notesOnDevice()).toBe(0);
  });

  it("keepNote resolves false and nothing throws when indexedDB is missing", async () => {
    globalThis.indexedDB = undefined as unknown as IDBFactory;
    expect(await keepNote(note())).toBe(false);
    expect(await storedNote(OWNER, NOTE_A)).toBeNull();
    expect(await storedNotes(OWNER)).toEqual([]);
    await expect(dropStoredNote(OWNER, NOTE_A)).resolves.toBeUndefined();
    await expect(clearSavedNotes()).resolves.toBeUndefined();
  });

  it("subscribeNoteStore calls back on keep and drop, and stops after unsubscribe", async () => {
    const cb = vi.fn();
    const off = subscribeNoteStore(cb);
    await keepNote(note());
    expect(cb).toHaveBeenCalledTimes(1);
    await dropStoredNote(OWNER, NOTE_A);
    expect(cb).toHaveBeenCalledTimes(2);
    off();
    await keepNote(note());
    expect(cb).toHaveBeenCalledTimes(2);
  });
});

describe("adoptDraft", () => {
  it("moves a new-note draft", async () => {
    const key = newNoteDraftKey(OWNER, "i1");
    seed(key, { doc: doc("draft"), template: "swot", noteId: NOTE_A });
    const got = await adoptDraft(OWNER, "i1", null);
    expect(got).toMatchObject({ owner: OWNER, itemId: "i1", noteId: NOTE_A, isNew: true, dirty: true, template: "swot", shareWithHost: false, baseUpdatedAt: null });
    expect(await storedNote(OWNER, NOTE_A)).toEqual(got);
    expect(localStorage.getItem(key!)).toBeNull();
  });

  it("gives a draft from before planned ids a fresh id", async () => {
    seed(newNoteDraftKey(OWNER, "i1"), { doc: doc("old"), template: null, noteId: null });
    const got = await adoptDraft(OWNER, "i1", null);
    expect(got?.noteId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await storedNote(OWNER, got!.noteId)).not.toBeNull();
  });

  it("moves an edit draft", async () => {
    const key = editDraftKey(OWNER, NOTE_A);
    seed(key, { doc: doc("edited"), template: null, noteId: null });
    const got = await adoptDraft(OWNER, "i1", { noteId: NOTE_A, baseUpdatedAt: "2026-12-01T10:00:00Z", shareWithHost: true });
    expect(got).toMatchObject({ noteId: NOTE_A, isNew: false, baseUpdatedAt: "2026-12-01T10:00:00Z", dirty: true, shareWithHost: true });
    expect(localStorage.getItem(key!)).toBeNull();
  });

  it("returns null when there is no draft", async () => {
    expect(await adoptDraft(OWNER, "i1", null)).toBeNull();
    expect(await adoptDraft(OWNER, "i1", { noteId: NOTE_A, baseUpdatedAt: "x", shareWithHost: false })).toBeNull();
  });

  it("leaves the store alone when it already has a dirty copy of that note, and still removes the old draft", async () => {
    await keepNote(note({ doc: doc("newer in store"), dirty: true }));
    const key = newNoteDraftKey(OWNER, "i1");
    seed(key, { doc: doc("older draft"), template: null, noteId: NOTE_A });
    const got = await adoptDraft(OWNER, "i1", null);
    expect(got).toBeNull();
    expect(JSON.stringify((await storedNote(OWNER, NOTE_A))?.doc)).toContain("newer in store");
    expect(localStorage.getItem(key!)).toBeNull();
  });

  it("adopts an edit draft over a clean kept copy, so its typing isn't lost", async () => {
    await keepNote(note({ doc: doc("server version"), isNew: false, baseUpdatedAt: "2026-11-01T10:00:00Z", dirty: false }));
    const key = editDraftKey(OWNER, NOTE_A);
    seed(key, { doc: doc("unsent typing"), template: null, noteId: null });
    const got = await adoptDraft(OWNER, "i1", { noteId: NOTE_A, baseUpdatedAt: "2026-12-01T10:00:00Z", shareWithHost: false });
    expect(got).toMatchObject({ dirty: true, isNew: false, baseUpdatedAt: "2026-12-01T10:00:00Z" });
    const stored = await storedNote(OWNER, NOTE_A);
    expect(stored?.dirty).toBe(true);
    expect(JSON.stringify(stored?.doc)).toContain("unsent typing");
    expect(localStorage.getItem(key!)).toBeNull();
  });

  it("keeps the localStorage draft when the store can't keep it", async () => {
    globalThis.indexedDB = undefined as unknown as IDBFactory;
    const key = newNoteDraftKey(OWNER, "i1");
    seed(key, { doc: doc("draft"), template: null, noteId: NOTE_A });
    expect(await adoptDraft(OWNER, "i1", null)).toBeNull();
    expect(localStorage.getItem(key!)).not.toBeNull();
  });
});

describe("settleNote", () => {
  const sent = () => note({ isNew: true, changedAt: 1_000 });
  const saved = () => note({ isNew: false, baseUpdatedAt: "T1", dirty: false, changedAt: 1_000 });

  it("keeps next as given when the copy is unchanged since it was sent", async () => {
    await keepNote(sent());
    expect(await settleNote(sent(), saved())).toEqual(saved());
    expect(await storedNote(OWNER, NOTE_A)).toEqual(saved());
  });

  it("keeps the newer typing, dirty, with next's base when the copy changed since", async () => {
    await keepNote(note({ doc: doc("newer"), changedAt: 2_000, template: "t", shareWithHost: true }));
    const kept = await settleNote(sent(), saved());
    expect(kept).toEqual(note({ doc: doc("newer"), changedAt: 2_000, template: "t", shareWithHost: true, isNew: false, baseUpdatedAt: "T1", dirty: true }));
    expect(await storedNote(OWNER, NOTE_A)).toEqual(kept);
  });

  it("writes nothing and resolves null when the copy is no longer there", async () => {
    expect(await settleNote(sent(), saved())).toBeNull();
    expect(await storedNote(OWNER, NOTE_A)).toBeNull();
  });

  it("a re-key keeps the new id and deletes the old one in the same call", async () => {
    await keepNote(sent());
    const next = note({ noteId: NOTE_B, isNew: true, baseUpdatedAt: null, dirty: true });
    expect(await settleNote(sent(), next)).toEqual(next);
    expect(await storedNote(OWNER, NOTE_A)).toBeNull();
    expect(await storedNote(OWNER, NOTE_B)).toEqual(next);
  });

  it("resolves failed, and throws nothing, without IndexedDB", async () => {
    vi.stubGlobal("indexedDB", undefined);
    await expect(settleNote(sent(), saved())).resolves.toBe("failed");
    vi.unstubAllGlobals();
  });
});

describe("a send whose answer may never come", () => {
  const saved = () => note({ isNew: false, baseUpdatedAt: "T0" });

  it("a copy kept before there was such a thing reads as it always did", async () => {
    await keepNote(saved());
    const got = await storedNote(OWNER, NOTE_A);
    expect(got).toEqual(saved());
    expect(got).not.toHaveProperty("unanswered");
  });

  it("markSending remembers what went, and a keep of the note (typing meanwhile) doesn't forget it", async () => {
    await keepNote(saved());
    await markSending(OWNER, NOTE_A, doc("hello"));
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0", doc: doc("hello and more"), changedAt: 2_000 }));
    expect(await storedNote(OWNER, NOTE_A)).toEqual(note({ isNew: false, baseUpdatedAt: "T0", doc: doc("hello and more"), changedAt: 2_000, unanswered: doc("hello") }));
  });

  it("markSending brings back no copy dropped meanwhile", async () => {
    await markSending(OWNER, NOTE_A, doc("hello"));
    expect(await storedNote(OWNER, NOTE_A)).toBeNull();
  });

  it("an answer of any kind forgets it: markAnswered, and a settle after a save", async () => {
    await keepNote(saved());
    await markSending(OWNER, NOTE_A, doc("hello"));
    await markAnswered(OWNER, NOTE_A);
    expect(await storedNote(OWNER, NOTE_A)).toEqual(saved());
    await markSending(OWNER, NOTE_A, doc("hello"));
    // Typing arrived while the save was out: the newer copy stays, on the new base, and forgets the send.
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0", doc: doc("newer"), changedAt: 2_000 }));
    const kept = await settleNote(saved(), note({ isNew: false, baseUpdatedAt: "T1", dirty: false }));
    expect(kept).toEqual(note({ isNew: false, baseUpdatedAt: "T1", doc: doc("newer"), changedAt: 2_000, dirty: true }));
    expect(await storedNote(OWNER, NOTE_A)).toEqual(kept);
  });

  it("what it remembers is read back through cleanDoc, and dropped when it isn't a document", async () => {
    await keepNote(note({ unanswered: { type: "doc", content: [{ type: "script" }, { type: "paragraph", content: [{ type: "text", text: "ok" }] }] } as unknown as NoteDoc }));
    expect(JSON.stringify((await storedNote(OWNER, NOTE_A))?.unanswered)).not.toContain("script");
    await keepNote(note({ noteId: NOTE_B, unanswered: "nope" as unknown as NoteDoc }));
    expect(await storedNote(OWNER, NOTE_B)).not.toHaveProperty("unanswered");
  });
});
