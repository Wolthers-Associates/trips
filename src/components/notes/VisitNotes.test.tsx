// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { UUID_RE } from "@/lib/notes/ids";
import { keepNote, storedNote, type StoredNote } from "@/lib/notes/note-store";
import { forgetMoves } from "@/lib/notes/note-sync";
import type { NoteDoc, VisitNote } from "@/lib/notes/types";

const h = vi.hoisted(() => ({
  save: vi.fn(),
  deleteNote: vi.fn(),
  uploads: vi.fn(),
  deletePhoto: vi.fn(),
  setTranscript: vi.fn(),
  resize: vi.fn(),
  upload: vi.fn(),
  addCrop: vi.fn(),
  deleteTake: vi.fn(),
}));
vi.mock("@/app/trips/[key]/note-actions", () => ({
  saveVisitNoteAction: h.save,
  deleteVisitNoteAction: h.deleteNote,
  photoUploadsAction: h.uploads,
  deletePhotoAction: h.deletePhoto,
  setTranscriptAction: h.setTranscript,
  addCropEstimateAction: h.addCrop,
}));
vi.mock("@/lib/notes/resize", () => ({ resizeToJpeg: h.resize }));
vi.mock("@/lib/notes/upload", () => ({ uploadNotePhoto: h.upload }));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: vi.fn(), deleteRecordingTakeAction: h.deleteTake }));
vi.mock("@/lib/notes/recording-queue", async () => (await import("./recording-queue.fake")).queueModule);
// The real loader, watched: the section starts fetching the editor's code when it appears.
const preload = vi.hoisted(() => ({ spy: vi.fn() }));
vi.mock("./LazyNoteEditor", async (original) => {
  const real = await original<typeof import("./LazyNoteEditor")>();
  preload.spy.mockImplementation(real.preloadNoteEditor);
  return { ...real, preloadNoteEditor: preload.spy };
});

import { q } from "./recording-queue.fake";
import VisitNotes from "./VisitNotes";

/** A note's id as the server gives it back. */
const PLANNED = "6f1d2c3b-4a59-4e8f-9a7b-1c2d3e4f5a6b";
const TAKE = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const STAMP = "2027-07-09T10:00:00.000Z";
const UPLOADING = "Still uploading from the phone it was recorded on";

const doc = (...content: NoteDoc[]): NoteDoc => ({ type: "doc", content });
const p = (text: string): NoteDoc => ({ type: "paragraph", content: [{ type: "text", text }] });

const note = (id: string, extra: Partial<VisitNote> = {}): VisitNote => ({
  id,
  kind: "visit",
  meeting: null,
  planItemId: "i1",
  companyId: "c1",
  content: doc(p(`Text of ${id}`)),
  text: `Text of ${id}`,
  template: null,
  shareWithHost: false,
  authorName: "Someone",
  mine: false,
  canEdit: false,
  canDelete: false,
  createdAt: "2027-07-07T13:05:00Z",
  updatedAt: "2027-07-07T13:05:00Z",
  photos: [],
  recordings: [],
  cropEstimate: null,
  ...extra,
});

const OLDER = note("older", { authorName: "Ann", shareWithHost: true, createdAt: "2027-07-07T13:05:00Z" });
const NEWER = note("newer", { authorName: "Bob", createdAt: "2027-07-08T09:30:00Z" });
const MINE = note("mine", { authorName: "Daniel", mine: true, canEdit: true, canDelete: true, createdAt: "2027-07-09T10:00:00Z" });
const STAFF_SEES = note("theirs", { authorName: "Guest", canDelete: true, createdAt: "2027-07-08T10:00:00Z" });

let listReplies: unknown[];
/** What every list reload answers once listReplies is used up. */
let listDefault: unknown;
let fetchMock: ReturnType<typeof vi.fn>;
const listCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]).startsWith("/api/visit-notes?"));

function paste(target: Element, text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
  event.clipboardData = { getData: (t: string) => (t === "text/plain" ? text : ""), types: ["text/plain"], files: [] };
  act(() => {
    target.dispatchEvent(event);
  });
}

/** Whose notes, as the server gives it (draftOwnerOf). */
const OWNER = "a1b2c3d4e5f60718";
const VISIT = { title: "Cooxupé", when: "Tue 6 Jul · 14:00–16:30" };
function show(props: Partial<Parameters<typeof VisitNotes>[0]> = {}) {
  return render(<VisitNotes itemId="i1" tripKey="RIC-DEC26" initial={[]} canWrite surface="calendar" draftOwner={OWNER} visit={VISIT} {...props} />);
}

const rows = () => within(screen.getByRole("region", { name: "Notes" })).getAllByRole("listitem");
const row = (name: string | RegExp) => screen.getByRole("button", { name });
const noteScreen = () => screen.getByRole("dialog", { name: "Note on Cooxupé" });
const section = () => screen.getByRole("region", { name: "Notes" });
/** The reader a row opened; Edit there opens the writer. */
const edit = () => fireEvent.click(within(noteScreen()).getByRole("button", { name: "Edit" }));
const more = () => fireEvent.click(within(noteScreen()).getByRole("button", { name: "More" }));
const pick = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));
const anId = expect.stringMatching(UUID_RE);
/** No signal until a test says so: the notes the section sends on its own stay on the device. */
let offline: boolean;
const NO_SIGNAL = new TypeError("Failed to fetch");
const kept = (o: Partial<StoredNote> = {}): StoredNote => ({
  owner: OWNER, itemId: "i1", noteId: PLANNED, doc: doc(p("Typed offline")), template: null, shareWithHost: false,
  isNew: true, baseUpdatedAt: null, dirty: true, changedAt: 1, ...o,
});
const waitingPart = (id: string, extra: Record<string, unknown> = {}) => ({
  id, takeId: TAKE, part: 1, mimeType: "audio/mp4", durationMs: 60_000, recordedAt: "2027-07-09T13:00:00.000Z", sizeBytes: 5,
  owner: OWNER, itemId: "i1", noteId: PLANNED, blob: new Blob(["audio"]), refused: null, ...extra,
});
const serverPart = (extra: Partial<VisitNote["recordings"][number]> = {}): VisitNote["recordings"][number] => ({
  id: "r1", takeId: TAKE, part: 1, url: "https://s/r1.m4a?token=a", mimeType: "audio/mp4", durationMs: 300_000,
  recordedAt: "2027-07-09T13:00:00Z", transcript: "Speaker 1: Bom dia", status: "done", ...extra,
});

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  forgetMoves();
  for (const fn of Object.values(h)) fn.mockReset();
  localStorage.clear();
  listReplies = [];
  listDefault = { notes: [], canWrite: true };
  fetchMock = vi.fn(async (url: string) => {
    if (url.startsWith("/api/visit-notes?")) {
      const next = listReplies.shift();
      if (next instanceof Error) throw next;
      if (next === 500) return { ok: false, status: 500, json: async () => ({ error: "Could not load notes" }) };
      return { ok: true, status: 200, json: async () => next ?? listDefault };
    }
    return { ok: true, status: 200, json: async () => ({ status: "done", transcript: "typed" }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  offline = false;
  h.save.mockImplementation(async (_item: string, input: { noteId?: string; newId?: string }) => {
    if (offline) throw NO_SIGNAL;
    return { ok: true, value: { noteId: input.noteId ?? input.newId, updatedAt: STAMP } };
  });
  h.deleteNote.mockResolvedValue({ ok: true });
  h.deletePhoto.mockResolvedValue({ ok: true });
  h.resize.mockResolvedValue({ blob: new Blob(["x"]), width: 1200, height: 900 });
  h.uploads.mockResolvedValue({ ok: true, value: [{ photoId: "ph1", path: "n/ph1.jpg", token: "tok" }] });
  h.upload.mockResolvedValue(undefined);
  h.addCrop.mockResolvedValue({ ok: true, value: { addedAt: "2026-12-14T17:00:00Z" } });
  h.deleteTake.mockResolvedValue({ ok: true });
  q.reset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("VisitNotes: the list", () => {
  it("lists notes newest first, as rows with author, time, first line and, if shared, the Shared with host tag", () => {
    show({ initial: [OLDER, NEWER] });
    expect(screen.getByRole("heading", { name: "Notes" })).toBeInTheDocument();
    const [first, second] = rows();
    // Times are on the trip's clock (São Paulo by default), the same on the server and in the browser.
    expect(within(first).getByRole("button", { name: "Note by Bob, 8 Jul 2027, 06:30" })).toBeInTheDocument();
    expect(within(first).getByText("Text of newer")).toBeInTheDocument();
    expect(within(first).queryByText("Shared with host")).toBeNull();
    expect(within(second).getByRole("button", { name: "Note by Ann, 7 Jul 2027, 10:05" })).toBeInTheDocument();
    expect(within(second).getByText("Shared with host")).toBeInTheDocument();
    // Rows don't carry the note itself.
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("shows times on the clock it is given", () => {
    show({ initial: [OLDER], timeZone: "Europe/Amsterdam" });
    expect(screen.getByText("7 Jul 2027, 15:05")).toBeInTheDocument();
  });

  it("offers no writer to someone who can't write, and says when there are no notes", () => {
    show({ canWrite: false });
    expect(screen.queryByRole("button", { name: "Add a note" })).toBeNull();
    expect(screen.getByText("No notes yet.")).toBeInTheDocument();
  });

  it("uses the trip page's colours on the trip surface", () => {
    show({ initial: [OLDER], surface: "trip" });
    expect(section().innerHTML).toContain("it-");
    expect(section().innerHTML).not.toContain("cal-");
  });

  it("keeps the current list when reloading it fails", async () => {
    listReplies.push(500);
    // A reload happens when a recording goes up.
    q.state.parts.push(waitingPart("w1"));
    show({ initial: [OLDER] });
    await within(section()).findByText("1 recording waiting to upload from this computer");
    await act(async () => {
      await q.dropPart("w1");
    });
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    expect(rows()).toHaveLength(1);
  });

  it("reloads every 15 seconds while a photo is still being read, and stops once none is", async () => {
    vi.useFakeTimers();
    try {
      const pending = { id: "p1", url: "https://s/p1.jpg", thumbUrl: null, width: 1, height: 1, transcript: null, status: "pending" as const };
      listDefault = { notes: [note("ph", { photos: [{ ...pending, status: "done", transcript: "Safra 26/27" }] })], canWrite: true };
      show({ initial: [note("ph", { photos: [pending] })] });
      fireEvent.click(row(/^Note by/));
      expect(within(noteScreen()).getByText("Reading…")).toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(14_000);
      });
      expect(listCalls()).toHaveLength(0);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      expect(listCalls()).toHaveLength(1);
      expect(screen.getByText("Safra 26/27")).toBeInTheDocument();
      expect(screen.queryByText("Reading…")).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(listCalls()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps looking while a photo is pending, even after a reload with no signal", async () => {
    vi.useFakeTimers();
    try {
      const pending = { id: "p1", url: "https://s/p1.jpg", thumbUrl: null, width: 1, height: 1, transcript: null, status: "pending" as const };
      listReplies.push(new TypeError("Failed to fetch"), 500);
      listDefault = { notes: [note("ph", { photos: [{ ...pending, status: "failed" }] })], canWrite: true };
      show({ initial: [note("ph", { photos: [pending] })] });
      fireEvent.click(row(/^Note by/));
      for (const calls of [1, 2, 3]) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(15_000);
        });
        expect(listCalls()).toHaveLength(calls);
      }
      expect(screen.getByText("Couldn't read this photo")).toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(listCalls()).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reloads every 15 seconds while a recording is being typed up", async () => {
    vi.useFakeTimers();
    try {
      listDefault = { notes: [note("rec", { recordings: [serverPart()] })], canWrite: true };
      show({ initial: [note("rec", { recordings: [serverPart({ status: "pending", transcript: null })] })] });
      fireEvent.click(row(/^Note by/));
      expect(screen.getByText("Typing up…")).toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15_000);
      });
      expect(listCalls()).toHaveLength(1);
      expect(screen.queryByText("Typing up…")).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(listCalls()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("VisitNotes: opening a note", () => {
  it("every row opens the reader; Edit, for a note you can edit, opens the writer with its text, and Close returns focus to the row", async () => {
    listDefault = { notes: [MINE, NEWER], canWrite: true };
    show({ initial: [MINE, NEWER] });
    const mineRow = row(/^Note by Daniel/);
    mineRow.focus();
    fireEvent.click(mineRow);
    expect(within(noteScreen()).getByText("Text of mine")).toBeInTheDocument();
    expect(within(noteScreen()).queryByRole("textbox", { name: "Note" })).toBeNull();
    edit();
    const box = await screen.findByRole("textbox", { name: "Note" });
    expect(noteScreen()).toContainElement(box);
    expect(box).toHaveTextContent("Text of mine");
    expect(within(noteScreen()).getByRole("button", { name: "Done" })).toBeInTheDocument();
    // Nothing of it in the Notes section: the list stays as it was.
    expect(within(section()).queryByRole("textbox")).toBeNull();
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mineRow).toHaveFocus();
    // Someone else's note: the reader, with no Edit and no Delete.
    fireEvent.click(row(/^Note by Bob/));
    expect(await within(noteScreen()).findByText("Text of newer")).toBeInTheDocument();
    expect(within(noteScreen()).getByText("by Bob")).toBeInTheDocument();
    expect(within(noteScreen()).queryByRole("button", { name: "Edit" })).toBeNull();
    expect(within(noteScreen()).queryByRole("button", { name: "More" })).toBeNull();
  });

  it("where the visit can't be written, even your own note has no Edit", async () => {
    listDefault = { notes: [MINE], canWrite: false };
    show({ initial: [MINE], canWrite: false });
    fireEvent.click(row(/^Note by Daniel/));
    expect(within(noteScreen()).getByText("Text of mine")).toBeInTheDocument();
    expect(within(noteScreen()).queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("a read-only note shows its photos and recordings, and Delete only when allowed", async () => {
    const photo = { id: "p1", url: "https://s/p1.jpg", thumbUrl: null, width: 1, height: 1, transcript: null, status: "pending" as const };
    show({ initial: [{ ...STAFF_SEES, photos: [photo], recordings: [serverPart(), serverPart({ id: "r2", part: 2, recordedAt: "2027-07-09T13:05:00Z", url: null, status: "pending" })] }] });
    fireEvent.click(row(/^Note by Guest/));
    const dialog = noteScreen();
    expect(within(dialog).getByText("Reading…")).toBeInTheDocument();
    expect(within(dialog).getByText("Recording · 10 min · 10:00")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Part 1 of 2")).toHaveAttribute("src", "https://s/r1.m4a?token=a");
    expect(within(dialog).getByText(UPLOADING)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Remove recording/ })).toBeNull();
    more();
    expect(screen.getByRole("menuitem", { name: "Delete this note" })).toBeInTheDocument();
  });

  it("uses the trip page's colours on the trip surface", async () => {
    show({ surface: "trip" });
    fireEvent.click(screen.getByRole("button", { name: "Add a note" }));
    await screen.findByRole("textbox", { name: "Note" });
    expect(noteScreen().className).toContain("bg-it-card");
    expect(noteScreen().outerHTML).not.toContain("cal-");
  });

  it("Add a note opens the writer, and Close with nothing in it leaves nothing behind", async () => {
    const confirm = vi.spyOn(window, "confirm");
    listDefault = { notes: [NEWER], canWrite: true };
    show({ initial: [NEWER] });
    fireEvent.click(screen.getByRole("button", { name: "Add a note" }));
    const box = await screen.findByRole("textbox", { name: "Note" });
    expect(noteScreen()).toContainElement(box);
    expect(within(section()).queryByRole("textbox")).toBeNull();
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(confirm).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
  });

  it("Done on a new note saves it, closes, and the list reloads with it", async () => {
    listDefault = { notes: [NEWER], canWrite: true };
    show();
    fireEvent.click(screen.getByRole("button", { name: "Add a note" }));
    paste(await screen.findByRole("textbox", { name: "Note" }), "Good meeting");
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(h.save).toHaveBeenCalledWith("i1", { newId: anId, content: doc(p("Good meeting")), shareWithHost: false, template: null, owner: OWNER });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(within(rows()[0]).getByText("Text of newer")).toBeInTheDocument();
  });

  it("Continue your note appears for a dirty new note kept on the device, and opens it with its text", async () => {
    offline = true;
    await keepNote(kept());
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Continue your note" }));
    expect(await screen.findByRole("textbox", { name: "Note" })).toHaveTextContent("Typed offline");
    // The section tried to send it as it appeared, and couldn't.
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1));
    offline = false;
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // With its planned id.
    expect(h.save).toHaveBeenLastCalledWith("i1", { newId: PLANNED, content: doc(p("Typed offline")), shareWithHost: false, template: null, owner: OWNER });
    // Sent, so there is nothing to continue.
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeInTheDocument();
  });

  it("a note kept on the device is sent as the section appears, so there is nothing to continue", async () => {
    await keepNote(kept());
    show();
    await waitFor(() => expect(h.save).toHaveBeenCalledWith("i1", { newId: PLANNED, content: doc(p("Typed offline")), shareWithHost: false, template: null, owner: OWNER }));
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue your note" })).toBeNull();
  });

  it("Continue your note also offers what an older version kept as a draft in the browser", async () => {
    localStorage.setItem(`trips:note-draft:${OWNER}:new:i1`, JSON.stringify({ doc: doc(p("Old draft")), template: null, noteId: PLANNED }));
    show();
    fireEvent.click(screen.getByRole("button", { name: "Continue your note" }));
    expect(await screen.findByRole("textbox", { name: "Note" })).toHaveTextContent("Old draft");
  });

  it("a note kept for another person is not offered", async () => {
    await keepNote(kept({ owner: "someone-else" }));
    show();
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue your note" })).toBeNull();
  });

  it("goes on with the note the server has under the planned id (its recordings went up first)", async () => {
    offline = true;
    await keepNote(kept());
    listDefault = { notes: [note(PLANNED, { content: doc(), text: "", mine: true, canEdit: true, canDelete: true, recordings: [serverPart()] })], canWrite: true };
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Continue your note" }));
    expect(await screen.findByRole("textbox", { name: "Note" })).toHaveTextContent("Typed offline");
    // The list brought the note in: its recording is shown on the screen, and what was typed is still there.
    expect(await within(noteScreen()).findByLabelText("Recording")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveTextContent("Typed offline");
    expect(rows()).toHaveLength(1);
  });

  it("opening the row of a note the server has under its planned id continues the text typed on this device", async () => {
    offline = true;
    await keepNote(kept());
    show({ initial: [note(PLANNED, { content: doc(), text: "", mine: true, canEdit: true, canDelete: true, recordings: [serverPart()] })] });
    fireEvent.click(row(/^Note by Someone/));
    edit();
    expect(await screen.findByRole("textbox", { name: "Note" })).toHaveTextContent("Typed offline");
    expect(await within(noteScreen()).findByLabelText("Recording")).toBeInTheDocument();
  });

  it("keeps the writer, and its editor, when the first photo makes the note and the list brings it in", async () => {
    show({ initial: [NEWER] });
    fireEvent.click(screen.getByRole("button", { name: "Add a note" }));
    const box = await screen.findByRole("textbox", { name: "Note" });
    paste(box, "Whiteboard");
    // Every reload from now on has the note under the id the writer planned.
    fetchMock.mockImplementation(async (url: string) => {
      if (!String(url).startsWith("/api/visit-notes?")) return { ok: true, status: 200, json: async () => ({ status: "done", transcript: "typed" }) };
      const id = h.save.mock.calls[0][1].newId as string;
      const created = note(id, { mine: true, canEdit: true, canDelete: true, content: doc(p("Whiteboard")), text: "Whiteboard", createdAt: "2027-07-09T12:00:00Z" });
      return { ok: true, status: 200, json: async () => ({ notes: [NEWER, created], canWrite: true }) };
    });
    const file = new File(["x"], "board.jpg", { type: "image/jpeg" });
    fireEvent.change(document.querySelector("input[type='file']") as HTMLInputElement, { target: { files: [file] } });
    await waitFor(() => expect(rows()).toHaveLength(2));
    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    // The same editor, the same text, and typing goes on.
    expect(screen.getByRole("textbox", { name: "Note" })).toBe(box);
    paste(box, " more");
    expect(box).toHaveTextContent("Whiteboard more");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });
});

describe("VisitNotes: notes and recordings kept on this device", () => {
  it("the notice counts notes and recordings waiting", async () => {
    offline = true;
    await keepNote(kept());
    await keepNote(kept({ noteId: "22222222-2222-4222-8222-222222222222", doc: doc(p("Another")) }));
    // Another visit's, another person's, and a clean one are not counted.
    await keepNote(kept({ noteId: "33333333-3333-4333-8333-333333333333", itemId: "i2" }));
    await keepNote(kept({ noteId: "44444444-4444-4444-8444-444444444444", owner: "someone-else" }));
    await keepNote(kept({ noteId: "55555555-5555-4555-8555-555555555555", dirty: false, isNew: false, baseUpdatedAt: STAMP }));
    q.state.parts.push(
      waitingPart("w1"),
      waitingPart("w2", { part: 2, recordedAt: "2027-07-09T13:05:00.000Z" }),
      waitingPart("w3", { takeId: "t2", noteId: "n-two", recordedAt: "2027-07-09T16:00:00.000Z" }),
      waitingPart("w4", { takeId: "t3", itemId: "i2" }),
      waitingPart("w5", { takeId: "t4", owner: "someone-else" }),
    );
    show({ initial: [NEWER] });
    expect(await within(section()).findByText("2 notes and 2 recordings waiting to upload from this computer")).toBeInTheDocument();
    // Every note of this person's the device holds was tried, whichever visit it is on.
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(3));
  });

  it("a blank copy kept for a note whose recordings are here is continued, not counted, and dropped once the list has the note", async () => {
    offline = true;
    q.state.parts.push(waitingPart("w1"));
    await keepNote(kept({ doc: doc({ type: "paragraph" } as unknown as NoteDoc) }));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Continue your note" }));
    await screen.findByRole("textbox", { name: "Note" });
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Only the recording waits as far as the notice goes: a blank copy holds an id, not a note.
    expect(await within(section()).findByText("1 recording waiting to upload from this computer")).toBeInTheDocument();
    expect(within(section()).queryByText(/\bnotes? and\b/)).toBeNull();
    expect(screen.getByRole("button", { name: "Continue your note" })).toBeInTheDocument();
    // The recording went up and made the note: the list has it, and the blank copy is gone.
    listDefault = { notes: [note(PLANNED, { content: doc(), text: "", mine: true, canEdit: true, canDelete: true, recordings: [serverPart()] })], canWrite: true };
    await act(async () => {
      await q.dropPart("w1");
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument());
    expect(await storedNote(OWNER, PLANNED)).toBeNull();
    expect(screen.queryByRole("button", { name: "Continue your note" })).toBeNull();
  });

  it("sends the notes kept here when the section appears and when the browser comes back online, and says when they're gone", async () => {
    offline = true;
    await keepNote(kept());
    show();
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1));
    expect(h.save.mock.calls[0]).toEqual(["i1", { newId: PLANNED, content: doc(p("Typed offline")), shareWithHost: false, template: null, owner: OWNER }]);
    expect(await within(section()).findByText("1 note waiting to upload from this computer")).toBeInTheDocument();
    // Signal is back.
    offline = false;
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(section()).queryByText(/waiting to upload/)).toBeNull());
    // The list is looked at again once a note has gone up.
    await waitFor(() => expect(listCalls().length).toBeGreaterThan(0));
    expect((await storedNote(OWNER, PLANNED))?.dirty).toBe(false);
  });

  it("Try again sends recordings and notes", async () => {
    offline = true;
    await keepNote(kept());
    q.state.parts.push(waitingPart("w1"));
    show();
    await within(section()).findByText("1 note and 1 recording waiting to upload from this computer");
    const flushes = q.flushQueue.mock.calls.length;
    const saves = h.save.mock.calls.length;
    offline = false;
    fireEvent.click(within(section()).getByRole("button", { name: "Try again" }));
    expect(q.flushQueue).toHaveBeenCalledTimes(flushes + 1);
    expect(q.flushQueue).toHaveBeenLastCalledWith(OWNER);
    await waitFor(() => expect(h.save.mock.calls.length).toBe(saves + 1));
  });

  it("marks the row of a note that still has something waiting here", async () => {
    q.state.parts.push(waitingPart("w1", { noteId: "mine" }));
    show({ initial: [MINE, NEWER] });
    expect(await within(rows()[0]).findByText("Waiting to upload")).toBeInTheDocument();
    expect(within(rows()[1]).queryByText("Waiting to upload")).toBeNull();
  });

  it("uploads waiting recordings when the Notes section appears", () => {
    show();
    expect(q.flushQueue).toHaveBeenCalledWith(OWNER);
  });

  it("a refused recording shows in the Notes section with the server's message and Remove from this phone", async () => {
    const refused = "That note is no longer there. Reload the page.";
    q.state.parts.push(waitingPart("w1", { refused }));
    show();
    expect(await within(section()).findByText(refused)).toBeInTheDocument();
    expect(within(section()).queryByText(/waiting to upload/)).toBeNull();
    fireEvent.click(within(section()).getByRole("button", { name: "Remove from this phone" }));
    await waitFor(() => expect(q.dropPart).toHaveBeenCalledWith("w1"));
    await waitFor(() => expect(within(section()).queryByText(refused)).toBeNull());
  });

  it("reloads the list once a recording waiting here has gone up", async () => {
    q.state.parts.push(waitingPart("w1"));
    show();
    await within(section()).findByText("1 recording waiting to upload from this computer");
    expect(listCalls()).toHaveLength(0);
    // The upload finished: the queue drops the part.
    await act(async () => {
      await q.dropPart("w1");
    });
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    expect(within(section()).queryByText(/waiting to upload/)).toBeNull();
  });
});

describe("VisitNotes: photo links", () => {
  const signed = (id: string, token: string) => ({
    id,
    url: `https://s/${id}.jpg?token=${token}`,
    thumbUrl: `https://s/${id}.thumb.jpg?token=${token}`,
    width: 1,
    height: 1,
    transcript: "typed",
    status: "done" as const,
  });
  const thumbOf = (n: number) => screen.getByRole("button", { name: `Open photo ${n}` }).querySelector("img");

  it("keeps a photo's links across reloads, so the browser doesn't fetch it again", async () => {
    const first = signed("p1", "a");
    // Each reload signs every link again, with a new token.
    listReplies.push({ notes: [note("ph", { photos: [signed("p1", "b"), signed("p2", "b")] })], canWrite: true });
    q.state.parts.push(waitingPart("w1"));
    show({ initial: [note("ph", { photos: [first, { ...signed("p2", "a"), thumbUrl: null }] })] });
    await within(section()).findByText("1 recording waiting to upload from this computer");
    fireEvent.click(row(/^Note by/));
    // A recording went up: the list is loaded again.
    await act(async () => {
      await q.dropPart("w1");
    });
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    // The thumbnail that wasn't there before is taken; the one shown keeps its link.
    await waitFor(() => expect(thumbOf(2)).toHaveAttribute("src", "https://s/p2.thumb.jpg?token=b"));
    expect(thumbOf(1)).toHaveAttribute("src", first.thumbUrl);
    fireEvent.click(screen.getByRole("button", { name: "Open photo 1" }));
    expect(within(screen.getByRole("dialog", { name: "Photo 1" })).getByRole("img")).toHaveAttribute("src", first.url);
  });

  it("reloads once with fresh links when a photo's link has expired", async () => {
    listReplies.push({ notes: [note("ph", { photos: [signed("p1", "fresh")] })], canWrite: true });
    show({ initial: [note("ph", { photos: [signed("p1", "old")] })] });
    fireEvent.click(row(/^Note by/));
    fireEvent.error(thumbOf(1)!);
    // The thumbnail fell back to the photo, whose link has expired too.
    fireEvent.error(thumbOf(1)!);
    await waitFor(() => expect(thumbOf(1)).toHaveAttribute("src", "https://s/p1.thumb.jpg?token=fresh"));
    expect(listCalls()).toHaveLength(1);
  });

  it("asks for fresh links only once while that reload is on its way", async () => {
    let answer!: (v: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    show({ initial: [note("ph", { photos: [{ ...signed("p1", "old"), thumbUrl: null }, { ...signed("p2", "old"), thumbUrl: null }] })] });
    fireEvent.click(row(/^Note by/));
    fireEvent.error(thumbOf(1)!);
    fireEvent.error(thumbOf(2)!);
    expect(listCalls()).toHaveLength(1);
    await act(async () => answer({ ok: true, status: 200, json: async () => ({ notes: [note("ph", { photos: [signed("p1", "new"), signed("p2", "new")] })], canWrite: true }) }));
    await waitFor(() => expect(thumbOf(2)).toHaveAttribute("src", "https://s/p2.thumb.jpg?token=new"));
  });

  it("keeps a recording's link across reloads, so a part being played isn't cut off", async () => {
    listReplies.push({ notes: [note("rec", { recordings: [serverPart({ url: "https://s/r1.m4a?token=b" })] })], canWrite: true });
    q.state.parts.push(waitingPart("w1"));
    show({ initial: [note("rec", { recordings: [serverPart()] })] });
    await within(section()).findByText("1 recording waiting to upload from this computer");
    fireEvent.click(row(/^Note by/));
    await act(async () => {
      await q.dropPart("w1");
    });
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    expect(within(noteScreen()).getByLabelText("Recording")).toHaveAttribute("src", "https://s/r1.m4a?token=a");
  });
});

describe("VisitNotes: deleting from the reader", () => {
  const open = (n: VisitNote) => {
    show({ initial: [n, NEWER] });
    fireEvent.click(row(new RegExp(`^Note by ${n.authorName}`)));
  };
  const remove = () => {
    more();
    pick("Delete this note");
  };

  it("deletes a note after confirming, drops this device's waiting parts first, and reloads the list", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    q.state.parts.push(waitingPart("w1", { noteId: "theirs" }));
    listDefault = { notes: [NEWER], canWrite: true };
    open(STAFF_SEES);
    await within(section()).findByText("1 recording waiting to upload from this computer");
    remove();
    // Not confirmed: nothing goes. The question names the recordings waiting here too.
    expect(confirm).toHaveBeenLastCalledWith("Delete this note and its recordings?");
    expect(h.deleteNote).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    remove();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(h.deleteNote).toHaveBeenCalledWith("theirs");
    // The phone's parts first, then an upload under way ends, then the delete: nothing goes up after it.
    expect(q.dropNoteParts).toHaveBeenCalledWith(OWNER, "theirs");
    expect(q.dropNoteParts.mock.invocationCallOrder[0]).toBeLessThan(q.flushSettled.mock.invocationCallOrder[0]);
    expect(q.flushSettled.mock.invocationCallOrder.at(-1)!).toBeLessThan(h.deleteNote.mock.invocationCallOrder[0]);
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(within(rows()[0]).getByText("Text of newer")).toBeInTheDocument();
  });

  it("asks about the photos and recordings it takes with it", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const photo = { id: "p1", url: "https://s/p1.jpg", thumbUrl: null, width: 1, height: 1, transcript: "typed", status: "done" as const };
    open({ ...STAFF_SEES, photos: [photo], recordings: [serverPart()] });
    remove();
    expect(confirm).toHaveBeenLastCalledWith("Delete this note, its photos and recordings?");
  });

  it("shows why a note couldn't be deleted, and keeps it", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteNote.mockResolvedValue({ ok: false, error: "You can't delete this note." });
    open(STAFF_SEES);
    remove();
    expect(await within(noteScreen()).findByRole("alert")).toHaveTextContent("You can't delete this note.");
    expect(noteScreen()).toBeInTheDocument();
  });

  it("says there's no signal when deleting can't reach the server, and keeps the note", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteNote.mockRejectedValue(new TypeError("Failed to fetch"));
    open(STAFF_SEES);
    remove();
    expect(await within(noteScreen()).findByRole("alert")).toHaveTextContent("No signal? That didn't go through. Try again.");
    expect(within(noteScreen()).getByText("Text of theirs")).toBeInTheDocument();
  });

  it("deleting the note an older draft was planned for drops that draft", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    localStorage.setItem(`trips:note-draft:${OWNER}:new:i1`, JSON.stringify({ doc: doc(p("Typed")), template: null, noteId: PLANNED }));
    open({ ...STAFF_SEES, id: PLANNED });
    remove();
    await waitFor(() => expect(h.deleteNote).toHaveBeenCalledWith(PLANNED));
    await waitFor(() => expect(localStorage.getItem(`trips:note-draft:${OWNER}:new:i1`)).toBeNull());
  });
});

describe("VisitNotes: crop estimates (staff)", () => {
  const STAFF_VISIT = { visitDay: "2026-12-14", companyName: "Cooxupé Santos" };
  // The visit is today: a visit more than a day ahead offers no box.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("offers Crop estimate in More on a note opened to read, to staff only, and opens the box", () => {
    const view = show({ initial: [NEWER], crop: STAFF_VISIT });
    fireEvent.click(row(/^Note by Bob/));
    expect(within(noteScreen()).queryByRole("region", { name: /Crop estimate/ })).toBeNull();
    more();
    pick("Crop estimate");
    expect(within(noteScreen()).getByRole("region", { name: "Crop estimate from Cooxupé Santos" })).toBeInTheDocument();
    view.unmount();
    show({ initial: [NEWER] });
    fireEvent.click(row(/^Note by Bob/));
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    expect(screen.queryByRole("region", { name: /Crop estimate/ })).toBeNull();
  });

  it("opens the box under a note being written from the Crop and harvest report template, once the server has it", async () => {
    const saved = note("n-new", { template: "crop-report", mine: true, canEdit: true, canDelete: true, createdAt: "2026-12-14T13:00:00Z" });
    show({ initial: [saved], crop: STAFF_VISIT });
    fireEvent.click(row(/^Note by Someone/));
    edit();
    await screen.findByRole("textbox", { name: "Note" });
    const dialog = noteScreen();
    expect(within(dialog).getByRole("region", { name: "Crop estimate from Cooxupé Santos" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Arabica")).toBeInTheDocument();
    expect(within(dialog).getByRole("group", { name: "Crop" })).toHaveTextContent("26/2727/28");
  });

  it("the writer's More has Crop estimate too, and a sent estimate shows its line in both screens", async () => {
    const sent = note("sent", { mine: true, canEdit: true, canDelete: true, createdAt: "2026-12-14T13:00:00Z", cropEstimate: { crop: "26/27", arabica: 4.2, conilon: null, addedAt: "2026-12-14T17:00:00Z" } });
    show({ initial: [sent], crop: STAFF_VISIT });
    fireEvent.click(row(/^Note by Someone/));
    expect(within(noteScreen()).getByText("Added to crop estimates · 14 Dec 2026")).toBeInTheDocument();
    edit();
    await screen.findByRole("textbox", { name: "Note" });
    expect(within(noteScreen()).getByText("Added to crop estimates · 14 Dec 2026")).toBeInTheDocument();
    more();
    pick("Crop estimate");
    expect(within(noteScreen()).getByRole("region", { name: "Crop estimate from Cooxupé Santos" })).toBeInTheDocument();
  });

  it("reloads the list once an estimate is added", async () => {
    const report = note("rep", { template: "crop-report" });
    listReplies.push({ notes: [{ ...report, cropEstimate: { crop: "26/27", arabica: 4.2, conilon: null, addedAt: "2026-12-14T17:00:00Z" } }], canWrite: true });
    show({ initial: [report], crop: STAFF_VISIT });
    fireEvent.click(row(/^Note by/));
    more();
    pick("Crop estimate");
    fireEvent.click(screen.getByRole("button", { name: "26/27" }));
    fireEvent.change(screen.getByLabelText("Arabica"), { target: { value: "4.2" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to crop estimates" }));
    // The panel says it, and so does the band under the top bar once the list has the estimate.
    await waitFor(() => expect(screen.getAllByText("Added to crop estimates · 14 Dec 2026")).toHaveLength(2));
    expect(h.addCrop).toHaveBeenCalledWith("rep", { crop: "26/27", arabica: 4.2, conilon: null });
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    await waitFor(() => expect(screen.getByText("26/27 · Arabica 4.2 · Conilon — · Total 4.2 million bags")).toBeInTheDocument());
  });
});

describe("VisitNotes: a day's meeting notes", () => {
  const ANCHOR = "meeting:5f0e6d7c-8b9a-4c1d-9e2f-3a4b5c6d7e8f:2027-07-09";
  const DAY = { title: "Meeting", when: "Fri 9 Jul" };
  const DINNER = note("dinner", {
    kind: "meeting",
    planItemId: null,
    companyId: "c9",
    meeting: { title: "Dinner with the buyers", companyId: "c9", companyName: "Nordic" },
    authorName: "Daniel",
    shareWithHost: true,
    createdAt: "2027-07-09T23:00:00Z",
  });
  const CAR = note("car", { kind: "meeting", planItemId: null, companyId: null, meeting: { title: "", companyId: null, companyName: null }, authorName: "Daniel" });

  it("is headed Meetings, offers a Meeting note, and lists each by its title and company; Wolthers only shows", () => {
    show({ itemId: ANCHOR, visit: DAY, initial: [CAR, DINNER], surface: "trip", headingLevel: 4 });
    expect(screen.getByRole("heading", { level: 4, name: "Meetings" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Meeting note" })).toBeInTheDocument();
    const [first, second] = within(screen.getByRole("region", { name: "Meetings" })).getAllByRole("listitem");
    expect(within(first).getByRole("button", { name: /^Dinner with the buyers meeting note by Daniel/ })).toHaveTextContent("· with Nordic");
    expect(within(first).queryByText("Wolthers only")).toBeNull();
    expect(within(first).queryByText("Shared with host")).toBeNull();
    // No title: "Meeting".
    expect(within(second).getByRole("button", { name: /^Meeting note by Daniel/ })).toBeInTheDocument();
    expect(within(second).getByText("Wolthers only")).toBeInTheDocument();
  });

  it("opens a meeting note's reader under its own title, with who it was with", () => {
    show({ itemId: ANCHOR, visit: DAY, initial: [DINNER], surface: "trip" });
    fireEvent.click(row(/^Dinner with the buyers meeting note/));
    const reader = screen.getByRole("dialog", { name: /Dinner with the buyers/ });
    expect(within(reader).getByText("With Nordic")).toBeInTheDocument();
    expect(within(reader).queryByText("Shared with host")).toBeNull();
  });

  it("opens a new meeting note on the meeting's writer", async () => {
    show({ itemId: ANCHOR, visit: DAY, surface: "trip" });
    fireEvent.click(screen.getByRole("button", { name: "Meeting note" }));
    expect(await screen.findByRole("dialog", { name: "Meeting note: Meeting" })).toBeInTheDocument();
    expect(await screen.findByRole("textbox", { name: "What was it?" })).toBeInTheDocument();
  });
});

describe("VisitNotes: the editor's code", () => {
  it("starts loading when a section that can write appears, before any note is opened", async () => {
    preload.spy.mockClear();
    show();
    expect(preload.spy).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("isn't fetched for a section that can only be read", async () => {
    preload.spy.mockClear();
    show({ canWrite: false });
    expect(preload.spy).not.toHaveBeenCalled();
  });
});
