// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ action: vi.fn() }));
vi.mock("@/app/trips/[key]/note-actions", () => ({ saveVisitNoteAction: h.action }));

import { keepNote, storedNote, storedNotes, type StoredNote } from "./note-store";
import { CHANGED_ELSEWHERE, CLOSE_WAIT_MS, EMPTY_NOTE, forgetMoves, holdNote, loadTheirs, NOTE_GONE, NOT_THIS_PERSON, PERMANENT_REFUSALS, SEND_LIMIT_MS, sendNote, settledSends, SYNC_DELAY_MS, syncAllNotes, syncNote } from "./note-sync";
import type { NoteDoc } from "./types";

const OWNER = "aaaaaaaaaaaaaaaa";
const NOTE_A = "11111111-1111-4111-8111-111111111111";
const NOTE_B = "22222222-2222-4222-8222-222222222222";
const doc = (text: string): NoteDoc => ({ type: "doc", content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }] });
const note = (o: Partial<StoredNote> = {}): StoredNote => ({
  owner: OWNER, itemId: "i1", noteId: NOTE_A, doc: doc("hello"), template: null, shareWithHost: false,
  isNew: true, baseUpdatedAt: null, dirty: true, changedAt: 1_000, ...o,
});
const ok = (updatedAt = "2026-12-13T10:00:00Z") => ({ ok: true, value: { noteId: NOTE_A, updatedAt } });
const fail = (error: string) => ({ ok: false, error });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  h.action.mockReset();
  forgetMoves();
});

describe("syncNote", () => {
  it("saved: clears dirty, records updatedAt as the new base, and isNew becomes false", async () => {
    await keepNote(note());
    h.action.mockResolvedValue(ok("T1"));
    expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "saved", updatedAt: "T1", noteId: NOTE_A });
    expect(await storedNote(OWNER, NOTE_A)).toEqual(note({ dirty: false, isNew: false, baseUpdatedAt: "T1" }));
  });

  it("sends newId for a new note and noteId for one the server has", async () => {
    await keepNote(note());
    await keepNote(note({ noteId: NOTE_B, isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValue(ok());
    await syncNote(OWNER, NOTE_A);
    await syncNote(OWNER, NOTE_B);
    const [, a] = h.action.mock.calls[0];
    const [, b] = h.action.mock.calls[1];
    expect(a.newId).toBe(NOTE_A);
    expect(a.noteId).toBeUndefined();
    expect(b.noteId).toBe(NOTE_B);
    expect(b.newId).toBeUndefined();
    expect(h.action.mock.calls[0][0]).toBe("i1");
    expect(a.content).toEqual(doc("hello"));
  });

  it("sends baseUpdatedAt, and keepMine only when asked", async () => {
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValue(ok());
    await syncNote(OWNER, NOTE_A);
    expect(h.action.mock.calls[0][1].baseUpdatedAt).toBe("T0");
    expect(h.action.mock.calls[0][1].keepMine).toBeUndefined();
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    await syncNote(OWNER, NOTE_A, { keepMine: true });
    expect(h.action.mock.calls[1][1].keepMine).toBe(true);
  });

  it("empty: a note with no text and hasMedia false is not sent, new or already saved", async () => {
    await keepNote(note({ doc: doc("") }));
    await keepNote(note({ noteId: NOTE_B, doc: doc(""), isNew: false, baseUpdatedAt: "T0" }));
    expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "empty", noteId: NOTE_A });
    expect(await syncNote(OWNER, NOTE_B, { hasMedia: false })).toEqual({ kind: "empty", noteId: NOTE_B });
    expect(h.action).not.toHaveBeenCalled();
    expect(await storedNote(OWNER, NOTE_A)).not.toBeNull();
    expect((await storedNote(OWNER, NOTE_B))?.dirty).toBe(true);
  });

  it("an emptied note with media is sent", async () => {
    await keepNote(note({ doc: doc(""), isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValue(ok("T2"));
    expect(await syncNote(OWNER, NOTE_A, { hasMedia: true })).toEqual({ kind: "saved", updatedAt: "T2", noteId: NOTE_A });
    expect(h.action).toHaveBeenCalledTimes(1);
  });

  it("expectPhotos sends an empty new note and passes expectPhotos: true to the action", async () => {
    await keepNote(note({ doc: doc("") }));
    h.action.mockResolvedValue(ok());
    expect((await syncNote(OWNER, NOTE_A, { expectPhotos: true })).kind).toBe("saved");
    expect(h.action.mock.calls[0][1].expectPhotos).toBe(true);
  });

  it("waiting: the action throwing (no signal) leaves the note dirty, and remembers what was sent", async () => {
    await keepNote(note());
    h.action.mockRejectedValue(new Error("Failed to fetch"));
    expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "waiting", noteId: NOTE_A });
    expect(await storedNote(OWNER, NOTE_A)).toEqual(note({ unanswered: doc("hello") }));
  });

  it("conflict: NOTE_CHANGED_ELSEWHERE leaves the note dirty and untouched", async () => {
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValue(fail(CHANGED_ELSEWHERE));
    expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "conflict", noteId: NOTE_A });
    expect(await storedNote(OWNER, NOTE_A)).toEqual(note({ isNew: false, baseUpdatedAt: "T0" }));
  });

  it("refused: NOTE_TOO_LONG and NOT_NOTE_AUTHOR keep the note dirty and return the server's message", async () => {
    await keepNote(note());
    for (const message of ["Keep a note under 20,000 characters.", "Only the author can change this note."]) {
      h.action.mockResolvedValue(fail(message));
      expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "refused", message, noteId: NOTE_A });
    }
    expect(await storedNote(OWNER, NOTE_A)).toEqual(note());
  });

  it("any other failure message waits", async () => {
    await keepNote(note());
    h.action.mockResolvedValue(fail("Something went wrong. Try again."));
    expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "waiting", noteId: NOTE_A });
  });

  it("a note deleted elsewhere becomes a new note", async () => {
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValueOnce(fail(NOTE_GONE)).mockResolvedValueOnce(ok("T9"));
    const out = await syncNote(OWNER, NOTE_A);
    const second = h.action.mock.calls[1][1];
    expect(out).toEqual({ kind: "saved", updatedAt: "T9", noteId: second.newId });
    expect(h.action).toHaveBeenCalledTimes(2);
    expect(second.newId).toBeTruthy();
    expect(second.newId).not.toBe(NOTE_A);
    expect(second.noteId).toBeUndefined();
    expect(second.baseUpdatedAt).toBeUndefined();
    const kept = await storedNotes(OWNER);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toEqual(note({ noteId: second.newId, isNew: false, baseUpdatedAt: "T9", dirty: false }));
    expect(await storedNote(OWNER, NOTE_A)).toBeNull();
  });

  it("a note deleted elsewhere stays a new note under its fresh id when the resend waits", async () => {
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValueOnce(fail(NOTE_GONE)).mockRejectedValueOnce(new Error("offline"));
    const out = await syncNote(OWNER, NOTE_A);
    expect(out.kind).toBe("waiting");
    const kept = await storedNotes(OWNER);
    expect(out.noteId).toBe(kept[0].noteId);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ isNew: true, baseUpdatedAt: null, dirty: true, doc: doc("hello") });
    expect(kept[0].noteId).not.toBe(NOTE_A);
  });

  it("changes typed during a save are not marked clean", async () => {
    await keepNote(note());
    let release!: (v: unknown) => void;
    h.action.mockImplementation(() => new Promise((r) => (release = r)));
    const pending = syncNote(OWNER, NOTE_A);
    await vi.waitFor(() => expect(h.action).toHaveBeenCalled());
    await keepNote(note({ doc: doc("hello again"), changedAt: 2_000 }));
    release(ok("T1"));
    expect(await pending).toEqual({ kind: "saved", updatedAt: "T1", noteId: NOTE_A });
    expect(await storedNote(OWNER, NOTE_A)).toEqual(note({ doc: doc("hello again"), changedAt: 2_000, dirty: true, isNew: false, baseUpdatedAt: "T1" }));
  });

  it("two calls at once send one request at a time", async () => {
    await keepNote(note());
    let running = 0;
    let most = 0;
    h.action.mockImplementation(async () => {
      running++;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, 10));
      running--;
      return ok("T1");
    });
    const [a, b] = await Promise.all([syncNote(OWNER, NOTE_A), syncNote(OWNER, NOTE_A)]);
    expect(most).toBe(1);
    expect(a.kind).toBe("saved");
    expect(b).toEqual({ kind: "saved", updatedAt: "T1", noteId: NOTE_A });
    // Nothing changed in between, so the second call has nothing more to send.
    expect(h.action).toHaveBeenCalledTimes(1);
  });

  it("a second call sends again when the note changed while the first ran", async () => {
    await keepNote(note());
    let release!: (v: unknown) => void;
    h.action.mockImplementationOnce(() => new Promise((r) => (release = r))).mockResolvedValue(ok("T2"));
    const first = syncNote(OWNER, NOTE_A);
    await vi.waitFor(() => expect(h.action).toHaveBeenCalled());
    const second = syncNote(OWNER, NOTE_A);
    await keepNote(note({ doc: doc("more"), changedAt: 2_000 }));
    release(ok("T1"));
    await first;
    expect(await second).toEqual({ kind: "saved", updatedAt: "T2", noteId: NOTE_A });
    expect(h.action).toHaveBeenCalledTimes(2);
    expect(h.action.mock.calls[1][1].content).toEqual(doc("more"));
    expect(h.action.mock.calls[1][1].baseUpdatedAt).toBe("T1");
    expect((await storedNote(OWNER, NOTE_A))?.dirty).toBe(false);
  });

  it("a note that is no longer kept is empty", async () => {
    expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "empty", noteId: NOTE_A });
    expect(h.action).not.toHaveBeenCalled();
  });
});

describe("settling a sent note", () => {
  it("typing written after the action resolves, before the settle, stays kept and dirty", async () => {
    await keepNote(note());
    // The newer copy lands the moment the server's answer arrives.
    h.action.mockImplementation(async () => {
      await keepNote(note({ doc: doc("typed late"), changedAt: 5_000 }));
      return ok("T1");
    });
    await syncNote(OWNER, NOTE_A);
    expect(await storedNote(OWNER, NOTE_A)).toEqual(note({ doc: doc("typed late"), changedAt: 5_000, dirty: true, isNew: false, baseUpdatedAt: "T1" }));
  });

  it("a note dropped while its send was out is not brought back", async () => {
    await keepNote(note());
    h.action.mockImplementation(async () => {
      await loadTheirs(OWNER, NOTE_A);
      return ok("T1");
    });
    expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "saved", updatedAt: "T1", noteId: NOTE_A });
    expect(await storedNote(OWNER, NOTE_A)).toBeNull();
  });

  it("a re-key whose new copy can't be kept leaves the old entry untouched", async () => {
    const old = note({ isNew: false, baseUpdatedAt: "T0" });
    await keepNote(old);
    const device = globalThis.indexedDB;
    h.action.mockImplementation(async () => {
      if (h.action.mock.calls.length === 1) return fail(NOTE_GONE);
      // The device stops taking writes before the settle.
      vi.stubGlobal("indexedDB", undefined);
      return ok("T9");
    });
    const out = await syncNote(OWNER, NOTE_A);
    vi.unstubAllGlobals();
    globalThis.indexedDB = device;
    expect(out).toMatchObject({ kind: "saved", noteId: NOTE_A });
    // Untouched but for what the send left before it went: the device couldn't write after it.
    expect(await storedNote(OWNER, NOTE_A)).toEqual({ ...old, unanswered: old.doc });
  });
});

describe("following a re-keyed note", () => {
  it("a call on the old id after a re-key syncs the note under its new id and sends no duplicate create", async () => {
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValueOnce(fail(NOTE_GONE)).mockResolvedValueOnce(ok("T9"));
    const first = await syncNote(OWNER, NOTE_A);
    expect(first.noteId).not.toBe(NOTE_A);
    const later = await syncNote(OWNER, NOTE_A);
    expect(later).toEqual({ kind: "saved", updatedAt: "T9", noteId: first.noteId });
    expect(h.action).toHaveBeenCalledTimes(2);
    expect(await storedNotes(OWNER)).toHaveLength(1);
    // Typing under the new id goes up as an edit of that id.
    const kept = (await storedNote(OWNER, first.noteId))!;
    await keepNote({ ...kept, doc: doc("more"), dirty: true, changedAt: 9_000 });
    h.action.mockResolvedValueOnce(ok("T10"));
    expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "saved", updatedAt: "T10", noteId: first.noteId });
    expect(h.action.mock.calls[2][1]).toMatchObject({ noteId: first.noteId, baseUpdatedAt: "T9" });
  });

  it("a call queued behind the re-keying call carries on with the new id", async () => {
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValueOnce(fail(NOTE_GONE)).mockResolvedValueOnce(ok("T9"));
    const [a, b] = await Promise.all([syncNote(OWNER, NOTE_A), syncNote(OWNER, NOTE_A)]);
    expect(a.kind).toBe("saved");
    expect(b).toEqual({ kind: "saved", updatedAt: "T9", noteId: a.noteId });
    expect(h.action).toHaveBeenCalledTimes(2);
    expect(await storedNotes(OWNER)).toHaveLength(1);
  });

  it("a chain of moves resolves to the last id", async () => {
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValueOnce(fail(NOTE_GONE)).mockRejectedValueOnce(new Error("offline"));
    const one = await syncNote(OWNER, NOTE_A);
    const kept = (await storedNote(OWNER, one.noteId))!;
    await keepNote({ ...kept, isNew: false, baseUpdatedAt: "T5" });
    h.action.mockResolvedValueOnce(fail(NOTE_GONE)).mockResolvedValueOnce(ok("T7"));
    const two = await syncNote(OWNER, one.noteId);
    expect(two.noteId).not.toBe(one.noteId);
    expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "saved", updatedAt: "T7", noteId: two.noteId });
  });
});

describe("syncAllNotes and loadTheirs", () => {
  it("a kept note is sent by syncAllNotes after a reload", async () => {
    await keepNote(note());
    h.action.mockResolvedValue(ok());
    await syncAllNotes(OWNER);
    expect(h.action).toHaveBeenCalledTimes(1);
    expect(h.action.mock.calls[0][1].content).toEqual(doc("hello"));
  });

  it("sends oldest change first and goes on past a failure", async () => {
    await keepNote(note({ noteId: NOTE_A, changedAt: 3_000 }));
    await keepNote(note({ noteId: NOTE_B, changedAt: 1_000, doc: doc("older") }));
    await keepNote(note({ noteId: "33333333-3333-4333-8333-333333333333", changedAt: 2_000, dirty: false }));
    h.action.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(ok());
    await syncAllNotes(OWNER);
    expect(h.action).toHaveBeenCalledTimes(2);
    expect(h.action.mock.calls[0][1].content).toEqual(doc("older"));
    expect((await storedNote(OWNER, NOTE_B))?.dirty).toBe(true);
    expect((await storedNote(OWNER, NOTE_A))?.dirty).toBe(false);
  });

  it("does not send an empty note", async () => {
    await keepNote(note({ doc: doc("") }));
    await syncAllNotes(OWNER);
    expect(h.action).not.toHaveBeenCalled();
  });

  it("loadTheirs drops the device's copy", async () => {
    await keepNote(note());
    await loadTheirs(OWNER, NOTE_A);
    expect(await storedNote(OWNER, NOTE_A)).toBeNull();
  });

  it("waits SYNC_DELAY_MS; a send gives up after SEND_LIMIT_MS; closing waits CLOSE_WAIT_MS", () => {
    expect(SYNC_DELAY_MS).toBe(3_000);
    expect(SEND_LIMIT_MS).toBe(20_000);
    expect(CLOSE_WAIT_MS).toBe(2_000);
  });
});

describe("sendNote", () => {
  it("saved: returns the note clean with its new base, and never touches the store", async () => {
    h.action.mockResolvedValue(ok("T1"));
    const n = note();
    const r = await sendNote(n);
    expect(r.result).toEqual({ kind: "saved", updatedAt: "T1" });
    expect(r.next).toEqual({ ...n, dirty: false, isNew: false, baseUpdatedAt: "T1" });
    expect(await storedNotes(OWNER)).toEqual([]);
  });

  it("waiting, conflict, refused and empty return the note as it was", async () => {
    const n = note({ isNew: false, baseUpdatedAt: "T0" });
    h.action.mockRejectedValueOnce(new Error("offline"));
    // No answer: the server may have it, so what was sent is remembered.
    expect(await sendNote(n)).toEqual({ result: { kind: "waiting" }, next: { ...n, unanswered: n.doc } });
    h.action.mockResolvedValueOnce(fail(CHANGED_ELSEWHERE));
    expect(await sendNote(n)).toEqual({ result: { kind: "conflict" }, next: n });
    h.action.mockResolvedValueOnce(fail("Only the author can change this note."));
    expect(await sendNote(n)).toEqual({ result: { kind: "refused", message: "Only the author can change this note." }, next: n });
    h.action.mockClear();
    const blank = note({ doc: doc("") });
    expect(await sendNote(blank)).toEqual({ result: { kind: "empty" }, next: blank });
    expect(h.action).not.toHaveBeenCalled();
    h.action.mockResolvedValueOnce(fail(EMPTY_NOTE));
    expect((await sendNote(n)).result).toEqual({ kind: "empty" });
  });

  it("NOTE_NOT_FOUND on a note that is already new is refused", async () => {
    h.action.mockResolvedValue(fail(NOTE_GONE));
    const n = note();
    expect(await sendNote(n)).toEqual({ result: { kind: "refused", message: NOTE_GONE }, next: n });
    expect(h.action).toHaveBeenCalledTimes(1);
  });

  it("deleted elsewhere: next is a new note under a fresh id, and the result is the one resend's", async () => {
    h.action.mockResolvedValueOnce(fail(NOTE_GONE)).mockResolvedValueOnce(fail("Keep a note under 20,000 characters."));
    const n = note({ isNew: false, baseUpdatedAt: "T0" });
    const r = await sendNote(n);
    expect(h.action).toHaveBeenCalledTimes(2);
    expect(r.result).toEqual({ kind: "refused", message: "Keep a note under 20,000 characters." });
    expect(r.next.noteId).not.toBe(NOTE_A);
    expect(r.next).toMatchObject({ isNew: true, baseUpdatedAt: null, dirty: true, doc: n.doc });
  });

  it("deleted elsewhere twice does not loop", async () => {
    h.action.mockResolvedValue(fail(NOTE_GONE));
    const r = await sendNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    expect(h.action).toHaveBeenCalledTimes(2);
    expect(r.result.kind).toBe("refused");
  });
});

describe("messages treated as permanent", () => {
  it("every message treated as permanent is still in MESSAGES", () => {
    const src = readFileSync("src/app/trips/[key]/action-helpers.ts", "utf8");
    expect(PERMANENT_REFUSALS).toHaveLength(5);
    for (const m of [...PERMANENT_REFUSALS, CHANGED_ELSEWHERE, EMPTY_NOTE, NOTE_GONE, NOT_THIS_PERSON]) expect(src).toContain(JSON.stringify(m));
    expect(PERMANENT_REFUSALS).not.toContain(CHANGED_ELSEWHERE);
    expect(PERMANENT_REFUSALS).not.toContain(NOTE_GONE);
    expect(PERMANENT_REFUSALS).not.toContain(NOT_THIS_PERSON);
  });
});

describe("whose note it is", () => {
  it("every save carries the note's owner on the device", async () => {
    await keepNote(note());
    await keepNote(note({ noteId: NOTE_B, isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValue(ok());
    await syncNote(OWNER, NOTE_A);
    await syncNote(OWNER, NOTE_B);
    expect(h.action.mock.calls.map(([, input]) => input.owner)).toEqual([OWNER, OWNER]);
  });

  it("someone else signed in: the note stays unsent for its owner, never a conflict and never dropped", async () => {
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValue(fail(NOT_THIS_PERSON));
    expect(await syncNote(OWNER, NOTE_A)).toEqual({ kind: "waiting", noteId: NOTE_A });
    // An answer came, so nothing of this try is remembered as maybe landed.
    expect(await storedNote(OWNER, NOTE_A)).toEqual(note({ isNew: false, baseUpdatedAt: "T0" }));
    expect((await sendNote(note())).next).toEqual(note());
  });
});

describe("holdNote: one sender per open note", () => {
  it("syncAllNotes skips a held note, sends the others, and sends it again once released", async () => {
    await keepNote(note());
    await keepNote(note({ noteId: NOTE_B, changedAt: 2_000 }));
    h.action.mockResolvedValue(ok());
    const release = holdNote(OWNER, NOTE_A);
    await syncAllNotes(OWNER);
    expect(h.action.mock.calls.map((c) => c[1].newId)).toEqual([NOTE_B]);
    expect((await storedNote(OWNER, NOTE_A))?.dirty).toBe(true);
    release();
    release(); // once only
    await syncAllNotes(OWNER);
    expect(h.action.mock.calls.map((c) => c[1].newId)).toEqual([NOTE_B, NOTE_A]);
  });

  it("two holders must both let go, and another person's hold is no hold", async () => {
    await keepNote(note());
    h.action.mockResolvedValue(ok());
    const a = holdNote(OWNER, NOTE_A);
    const b = holdNote(OWNER, NOTE_A);
    holdNote("bbbbbbbbbbbbbbbb", NOTE_A);
    a();
    await syncAllNotes(OWNER);
    expect(h.action).not.toHaveBeenCalled();
    b();
    await syncAllNotes(OWNER);
    expect(h.action).toHaveBeenCalledTimes(1);
  });

  it("a hold on a note that was re-keyed covers its new id", async () => {
    await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
    h.action.mockResolvedValueOnce(fail(NOTE_GONE)).mockResolvedValue({ ok: true, value: { noteId: "x", updatedAt: "T5" } });
    const out = await syncNote(OWNER, NOTE_A);
    expect(out.noteId).not.toBe(NOTE_A);
    await keepNote(note({ noteId: out.noteId, dirty: true }));
    h.action.mockClear();
    holdNote(OWNER, NOTE_A);
    await syncAllNotes(OWNER);
    expect(h.action).not.toHaveBeenCalled();
  });

  it("settledSends waits for a send under way for the note, and is at once when there is none", async () => {
    await keepNote(note());
    await settledSends(OWNER, NOTE_A);
    let answer!: (v: unknown) => void;
    h.action.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const sending = syncNote(OWNER, NOTE_A);
    await vi.waitFor(() => expect(h.action).toHaveBeenCalled());
    let settled = false;
    void settledSends(OWNER, NOTE_A).then(() => (settled = true));
    await new Promise((r) => setTimeout(r, 10));
    expect(settled).toBe(false);
    answer(ok("T1"));
    await sending;
    await settledSends(OWNER, NOTE_A);
    expect(settled).toBe(true);
  });
});

describe("a save whose answer never came", () => {
  const saved = (o: Partial<StoredNote> = {}) => note({ isNew: false, baseUpdatedAt: "T0", ...o });

  it("the next save carries the document of the try that went unanswered, and an answer forgets it", async () => {
    await keepNote(saved());
    h.action.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await syncNote(OWNER, NOTE_A);
    // Typed on, as the session keeps it: a whole copy of the note.
    await keepNote(saved({ doc: doc("hello, and more"), changedAt: 2_000 }));
    h.action.mockResolvedValueOnce(ok("T1"));
    expect((await syncNote(OWNER, NOTE_A)).kind).toBe("saved");
    expect(h.action.mock.calls[1][1]).toMatchObject({ noteId: NOTE_A, baseUpdatedAt: "T0", content: doc("hello, and more"), unanswered: doc("hello") });
    expect(await storedNote(OWNER, NOTE_A)).not.toHaveProperty("unanswered");
  });

  it("the first try of a note carries none, and neither does a new note", async () => {
    await keepNote(saved());
    await keepNote(note({ noteId: NOTE_B }));
    h.action.mockRejectedValue(new TypeError("Failed to fetch"));
    await syncNote(OWNER, NOTE_A);
    await syncNote(OWNER, NOTE_B);
    await syncNote(OWNER, NOTE_B);
    expect(h.action.mock.calls[0][1]).not.toHaveProperty("unanswered");
    expect(h.action.mock.calls[2][1]).not.toHaveProperty("unanswered");
  });

  it("an answer that isn't a save forgets it too", async () => {
    await keepNote(saved());
    h.action.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(fail(CHANGED_ELSEWHERE));
    await syncNote(OWNER, NOTE_A);
    expect((await syncNote(OWNER, NOTE_A)).kind).toBe("conflict");
    expect(await storedNote(OWNER, NOTE_A)).toEqual(saved());
  });
});

/** Lets the device's writes (fake-indexeddb runs them on setImmediate, which these tests leave real) go on. */
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("a send that hangs", () => {
  it("gives up after SEND_LIMIT_MS: waiting, the note still dirty, and what went remembered", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await keepNote(note({ isNew: false, baseUpdatedAt: "T0" }));
      h.action.mockImplementation(() => new Promise(() => {}));
      let out: unknown;
      void syncNote(OWNER, NOTE_A).then((o) => (out = o));
      while (h.action.mock.calls.length === 0) await tick();
      await vi.advanceTimersByTimeAsync(SEND_LIMIT_MS - 1);
      for (let i = 0; i < 5; i++) await tick();
      expect(out).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      while (out === undefined) await tick();
      expect(out).toEqual({ kind: "waiting", noteId: NOTE_A });
      expect(await storedNote(OWNER, NOTE_A)).toEqual(note({ isNew: false, baseUpdatedAt: "T0", unanswered: doc("hello") }));
    } finally {
      vi.useRealTimers();
    }
  });

  it("an answer in time leaves no timer behind", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await keepNote(note());
      h.action.mockResolvedValue(ok("T1"));
      expect((await syncNote(OWNER, NOTE_A)).kind).toBe("saved");
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("syncAllNotes: one run at a time per owner", () => {
  it("a call while one runs starts no second run; the run goes round once more and sends what changed meanwhile", async () => {
    await keepNote(note({ noteId: NOTE_A, changedAt: 1_000 }));
    await keepNote(note({ noteId: NOTE_B, changedAt: 9_000, doc: doc("b") }));
    let running = 0;
    let most = 0;
    let holdB = true;
    let answerB = () => {};
    h.action.mockImplementation(async (_item: string, input: { newId?: string; noteId?: string }) => {
      running++;
      most = Math.max(most, running);
      const id = input.newId ?? input.noteId;
      if (id === NOTE_B && holdB) await new Promise<void>((resolve) => (answerB = resolve));
      running--;
      return { ok: true, value: { noteId: id, updatedAt: "T1" } };
    });
    const first = syncAllNotes(OWNER);
    // A has gone up; B is out and hangs. A is typed in again meanwhile.
    await vi.waitFor(() => expect(h.action).toHaveBeenCalledTimes(2));
    await keepNote(note({ noteId: NOTE_A, changedAt: 5_000, doc: doc("a again"), isNew: false, baseUpdatedAt: "T1" }));
    const second = syncAllNotes(OWNER);
    const third = syncAllNotes(OWNER);
    await new Promise((r) => setTimeout(r, 20));
    // Nothing else went out beside B.
    expect(h.action).toHaveBeenCalledTimes(2);
    holdB = false;
    answerB();
    await Promise.all([first, second, third]);
    expect(most).toBe(1);
    expect(h.action).toHaveBeenCalledTimes(3);
    expect(h.action.mock.calls[2][1]).toMatchObject({ noteId: NOTE_A, content: doc("a again") });
    expect((await storedNotes(OWNER, { dirty: true })).length).toBe(0);
  });

  it("a run that has ended doesn't stop the next", async () => {
    await keepNote(note());
    h.action.mockResolvedValue(ok());
    await syncAllNotes(OWNER);
    await keepNote(note({ doc: doc("more"), isNew: false, baseUpdatedAt: "T1", changedAt: 2_000 }));
    await syncAllNotes(OWNER);
    expect(h.action).toHaveBeenCalledTimes(2);
  });
});
