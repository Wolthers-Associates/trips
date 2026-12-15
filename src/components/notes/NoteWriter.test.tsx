// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { templateById } from "@/lib/notes/templates";
import { UUID_RE } from "@/lib/notes/ids";
import * as noteStore from "@/lib/notes/note-store";
import { keepNote, storedNote, storedNotes, type StoredNote } from "@/lib/notes/note-store";
import { CLOSE_WAIT_MS, forgetMoves } from "@/lib/notes/note-sync";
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
  startTake: vi.fn(),
  live: vi.fn(),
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
vi.mock("@/lib/notes/recorder", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/notes/recorder")>()), startTake: h.startTake }));
vi.mock("@/lib/notes/live-stream", () => ({ startLiveStream: h.live }));
vi.mock("@/lib/notes/recording-queue", async () => (await import("./recording-queue.fake")).queueModule);

import { readLive } from "@/lib/notes/live-store";
import type { LiveStreamOptions } from "@/lib/notes/live-stream";
import type { RecordedPart, StopReason } from "@/lib/notes/recorder";
import { q } from "./recording-queue.fake";
import NoteWriter from "./NoteWriter";

const OWNER = "a1b2c3d4e5f60718";
const VISIT = { title: "Cooxupé", when: "Tue 6 Jul · 14:00–16:30" };
const SERVER_ID = "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f";
const PLANNED = "6f1d2c3b-4a59-4e8f-9a7b-1c2d3e4f5a6b";
const TAKE = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const STAMP = "2027-07-09T10:00:00.000Z";
const CHANGED_ELSEWHERE = "This note was changed on another device.";
const EMPTY_NOTE = "Write something, or add a photo or a recording.";
const COPY_GENERIC = "Something went wrong. Try again, or reload the page.";
const NOT_KEPT = "This note isn't saved yet and this device can't keep it. Close anyway?";
const anId = expect.stringMatching(UUID_RE);

const doc = (...content: NoteDoc[]): NoteDoc => ({ type: "doc", content });
const p = (text: string): NoteDoc => ({ type: "paragraph", content: [{ type: "text", text }] });
const h2 = (text: string): NoteDoc => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const serverNote = (extra: Partial<VisitNote> = {}): VisitNote => ({
  id: SERVER_ID,
  kind: "visit",
  meeting: null,
  planItemId: "i1",
  companyId: "c1",
  content: doc(p("Saved text")),
  text: "Saved text",
  template: null,
  shareWithHost: false,
  authorName: "Daniel",
  mine: true,
  canEdit: true,
  canDelete: true,
  createdAt: "2027-07-09T09:00:00Z",
  updatedAt: STAMP,
  photos: [],
  recordings: [],
  cropEstimate: null,
  ...extra,
});
const photo = { id: "p1", url: "https://s/p1.jpg", thumbUrl: null, width: 1, height: 1, transcript: "typed", status: "done" as const };
const serverPart = (extra: Partial<VisitNote["recordings"][number]> = {}): VisitNote["recordings"][number] => ({
  id: "r1", takeId: TAKE, part: 1, url: "https://s/r1.m4a?token=a", mimeType: "audio/mp4", durationMs: 300_000,
  recordedAt: "2027-07-09T13:00:00Z", transcript: "Speaker 1: Bom dia", status: "done", ...extra,
});
const waitingPart = (id: string, extra: Record<string, unknown> = {}) => ({
  id, takeId: TAKE, part: 1, mimeType: "audio/mp4", durationMs: 60_000, recordedAt: "2027-07-09T13:00:00.000Z", sizeBytes: 5,
  owner: OWNER, itemId: "i1", noteId: PLANNED, blob: new Blob(["audio"]), refused: null, ...extra,
});
/** A note kept on the device, as the hook leaves it. */
const kept = (o: Partial<StoredNote> = {}): StoredNote => ({
  owner: OWNER, itemId: "i1", noteId: PLANNED, doc: doc(p("Typed offline")), template: null, shareWithHost: false,
  isNew: true, baseUpdatedAt: null, dirty: true, changedAt: 1, ...o,
});

function paste(target: Element, text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
  event.clipboardData = { getData: (t: string) => (t === "text/plain" ? text : ""), types: ["text/plain"], files: [] };
  act(() => {
    target.dispatchEvent(event);
  });
}

type Props = Parameters<typeof NoteWriter>[0];
let spies: { onClose: Mock<() => void>; onChanged: Mock<() => void>; onDeleted: Mock<(id: string) => void>; onLinksExpired: Mock<() => void> };
function write(props: Partial<Props> = {}) {
  const all: Props = { itemId: "i1", note: null, visit: VISIT, surface: "calendar", draftOwner: OWNER, timeZone: "America/Sao_Paulo", ...spies, ...props };
  const view = render(<NoteWriter {...all} />);
  return { ...view, again: (next: Partial<Props>) => view.rerender(<NoteWriter {...all} {...next} />) };
}
const screenEl = () => screen.getByRole("dialog", { name: "Note on Cooxupé" });
const box = () => screen.findByRole("textbox", { name: "Note" });
const footer = () => screenEl().querySelector("[data-note-footer]") as HTMLElement;
const top = (name: string) => within(screenEl()).getByRole("button", { name });
const done = () => fireEvent.click(top("Done"));
/** Opens the writer, and types into it. */
async function typed(text: string, props: Partial<Props> = {}) {
  const view = write(props);
  paste(await box(), text);
  return view;
}

let order: string[];
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  forgetMoves();
  localStorage.clear();
  order = [];
  spies = { onClose: vi.fn(() => void order.push("closed")), onChanged: vi.fn(), onDeleted: vi.fn(), onLinksExpired: vi.fn() };
  for (const fn of Object.values(h)) fn.mockReset();
  h.save.mockImplementation(async (_item: string, input: { noteId?: string; newId?: string; content: NoteDoc; expectPhotos?: boolean }) => {
    order.push("save");
    // As the server: a note with nothing in it is refused, unless its photos are on their way.
    if (!input.expectPhotos && JSON.stringify(input.content).indexOf('"text"') < 0) return { ok: false, error: EMPTY_NOTE };
    return { ok: true, value: { noteId: input.noteId ?? input.newId, updatedAt: STAMP } };
  });
  h.deleteNote.mockResolvedValue({ ok: true });
  h.deletePhoto.mockResolvedValue({ ok: true });
  h.resize.mockResolvedValue({ blob: new Blob(["x"]), width: 1200, height: 900 });
  h.uploads.mockResolvedValue({ ok: true, value: [{ photoId: "ph1", path: "n/ph1.jpg", token: "tok" }] });
  h.upload.mockResolvedValue(undefined);
  h.addCrop.mockResolvedValue({ ok: true, value: { addedAt: "2026-12-14T17:00:00Z" } });
  h.deleteTake.mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ status: "done", transcript: "typed" }) })));
  q.reset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("NoteWriter: the screen", () => {
  it("the writer has no Save and no Discard button", async () => {
    write({ note: serverNote() });
    await box();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Discard/ })).toBeNull();
    expect(top("Done")).toBeEnabled();
    expect(top("Close")).toBeEnabled();
    // The top bar is the visit, then the state of the note, then Done.
    expect(within(screenEl()).getByText("Cooxupé")).toBeInTheDocument();
    expect(within(screenEl()).getByText("Tue 6 Jul · 14:00–16:30")).toBeInTheDocument();
  });

  it("the writing box reaches the bottom of the screen", async () => {
    write({ note: serverNote() });
    const text = await box();
    const editor = screen.getByRole("toolbar", { name: "Formatting" }).parentElement as HTMLElement;
    expect(editor.className).toContain("flex-1");
    expect(text.className).toMatch(/(^|\s)flex-1(\s|$)/);
    // The page column it sits in is as tall as the body, and a column, so flex-1 means down to the bottom bar.
    const page = editor.parentElement as HTMLElement;
    expect(page.className).toContain("flex flex-col");
    expect((page.parentElement as HTMLElement).className).toContain("min-h-full");
  });

  it("opens with the note's text on a saved note, and only then the editor", async () => {
    write({ note: serverNote() });
    expect(await box()).toHaveTextContent("Saved text");
    // A saved note has no template offer.
    expect(screen.queryByRole("combobox", { name: "Start from a template" })).toBeNull();
  });

  it("the template drop-down is gone: the note type is a menu in the top bar", async () => {
    write();
    await box();
    expect(screen.queryByRole("combobox", { name: "Start from a template" })).toBeNull();
    expect(top("Note type")).toBeInTheDocument();
  });

  it("picking a type on an empty note fills it, and the session keeps it with its id", async () => {
    write();
    await box();
    fireEvent.click(top("Note type"));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "SWOT" }));
    expect(within(screenEl()).getAllByRole("heading", { level: 2 }).map((x) => x.textContent)).toEqual(["Strengths", "Weaknesses", "Opportunities", "Threats"]);
    expect(top("SWOT")).toBeInTheDocument();
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalled());
    expect(h.save.mock.calls[0][1]).toMatchObject({ newId: anId, template: "swot", content: templateById("swot")!.doc });
  });

  it("picking a type on a written note adds only the missing sections, and what was written is still there", async () => {
    const written = doc(h2("Attendees"), p("Ann and Bo"), h2("Notes of mine"), p("Dry spell in September"));
    write({ note: serverNote({ content: written, text: "Attendees\nAnn and Bo\nNotes of mine\nDry spell in September" }) });
    await box();
    fireEvent.click(top("Note type"));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Meeting minutes" }));
    const headings = within(screenEl()).getAllByRole("heading", { level: 2 }).map((x) => x.textContent);
    // "Attendees" was there already (once); the rest of the type follows what was written.
    expect(headings).toEqual(["Attendees", "Notes of mine", "Agenda", "Discussion", "Decisions", "Action items"]);
    expect(await box()).toHaveTextContent("Ann and Bo");
    expect(await box()).toHaveTextContent("Dry spell in September");
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalled());
    const sent = h.save.mock.calls[0][1] as { content: NoteDoc; template: string };
    expect(sent.template).toBe("minutes");
    expect(sent.content.content!.slice(0, 4)).toEqual(written.content);
  });

  it("the bottom bar has Photo and Record, and Share with host is in the top bar from 900 px and goes with the note", async () => {
    write();
    paste(await box(), "Good meeting");
    const names = within(footer()).getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual(["Photo", "Record"]);
    expect(within(footer()).queryByRole("checkbox", { name: "Share with host" })).toBeNull();
    fireEvent.click(within(screenEl().querySelector("[data-note-status]") as HTMLElement).getByRole("checkbox", { name: "Share with host" }));
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalled());
    expect(h.save.mock.calls[0][1]).toMatchObject({ shareWithHost: true });
  });

  it("uses the trip page's colours on the trip surface", async () => {
    write({ surface: "trip" });
    await box();
    expect(screenEl().className).toContain("bg-it-card");
    expect(screenEl().outerHTML).not.toContain("cal-");
  });

  it("keeps the editor's toolbar at the top of the screen's body while a long note scrolls", async () => {
    for (const surface of ["calendar", "trip"] as const) {
      const view = write({ surface });
      await box();
      const toolbar = within(screenEl()).getByRole("toolbar", { name: "Formatting" });
      expect(toolbar.className).toContain("sticky");
      expect(toolbar.className.split(" ")).toContain("top-0");
      view.unmount();
    }
  });

  it("uploads waiting recordings when the note screen appears", async () => {
    write();
    await box();
    expect(q.flushQueue).toHaveBeenCalledWith(OWNER);
  });

  it("leaves Escape to a photo opened from the screen, and stays open", async () => {
    const confirm = vi.spyOn(window, "confirm");
    write({ note: serverNote({ photos: [photo] }) });
    await box();
    fireEvent.click(within(screenEl()).getByRole("button", { name: "Open photo 1" }));
    const viewer = screen.getByRole("dialog", { name: "Photo 1" });
    fireEvent.keyDown(within(viewer).getByRole("button", { name: "Close" }), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Photo 1" })).toBeNull();
    expect(screenEl()).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
    expect(spies.onClose).not.toHaveBeenCalled();
  });

  it("opens the crop estimate panel for a Crop and harvest report when the visit has one, once the server has the note", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
    try {
      const crop = { visitDay: "2026-12-14", companyName: "Cooxupé Santos" };
      const view = write({ note: serverNote({ template: "crop-report" }), crop });
      await box();
      expect(within(screenEl()).getByRole("region", { name: "Crop estimate from Cooxupé Santos" })).toBeInTheDocument();
      view.unmount();
      write({ note: serverNote({ template: "crop-report" }) });
      await box();
      expect(screen.queryByRole("region", { name: /Crop estimate/ })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("NoteWriter: crop estimate in More", () => {
  const crop = { visitDay: "2026-12-14", companyName: "Cooxupé Santos" };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("More has Crop estimate when the visit has one and the server has the note, and it opens the panel", async () => {
    write({ note: serverNote(), crop });
    await box();
    expect(screen.queryByRole("region", { name: /Crop estimate/ })).toBeNull();
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Crop estimate" }));
    expect(within(screenEl()).getByLabelText("Arabica")).toBeInTheDocument();
  });

  it("a new note, or one without a crop, has no Crop estimate item", async () => {
    write({ note: null, crop });
    await box();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });
});

describe("NoteWriter: Done and Close", () => {
  it("Done flushes and closes; a conflict keeps the screen open with the two choices", async () => {
    h.save.mockResolvedValue({ ok: false, error: CHANGED_ELSEWHERE });
    await typed(" and more", { note: serverNote() });
    done();
    expect(await screen.findByText(CHANGED_ELSEWHERE)).toBeInTheDocument();
    expect(spies.onClose).not.toHaveBeenCalled();
    expect(screenEl()).toBeInTheDocument();
    expect(within(screenEl()).getByRole("button", { name: "Load that version" })).toBeInTheDocument();
    expect(within(screenEl()).getByRole("button", { name: "Keep mine" })).toBeInTheDocument();
    // Close doesn't leave it either: the note isn't saved.
    fireEvent.click(top("Close"));
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(top("Close")).toBeEnabled());
    expect(spies.onClose).not.toHaveBeenCalled();
    // Keep mine sends it again over theirs.
    h.save.mockClear();
    h.save.mockResolvedValue({ ok: true, value: { noteId: SERVER_ID, updatedAt: "2027-07-09T11:00:00.000Z" } });
    fireEvent.click(within(screenEl()).getByRole("button", { name: "Keep mine" }));
    await waitFor(() => expect(h.save.mock.calls[0]?.[1]).toMatchObject({ keepMine: true }));
    // Then Done closes.
    await screen.findByText("Saved");
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
  });

  it("Done saves the typed note under its planned id and the device keeps no copy once it has landed", async () => {
    await typed("Good meeting");
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(h.save).toHaveBeenCalledTimes(1);
    const sent = h.save.mock.calls[0][1];
    expect(sent).toEqual({ newId: anId, content: doc(p("Good meeting")), shareWithHost: false, template: null, owner: OWNER });
    // Its copy on the device is the server's version, no longer waiting to go.
    expect((await storedNote(OWNER, sent.newId))?.dirty).toBe(false);
  });

  it("saves a saved note under its id, on the version it was opened on", async () => {
    await typed(" and more", { note: serverNote() });
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalled());
    const [item, sent] = h.save.mock.calls[0];
    expect(item).toBe("i1");
    expect(sent).toMatchObject({ noteId: SERVER_ID, baseUpdatedAt: STAMP, shareWithHost: false, template: null, owner: OWNER });
    expect(sent).not.toHaveProperty("newId");
    expect(JSON.stringify(sent.content)).toContain("Saved text");
    expect(JSON.stringify(sent.content)).toContain("and more");
  });

  it("a saved note opened and closed untouched closes without sending anything", async () => {
    const confirm = vi.spyOn(window, "confirm");
    write({ note: serverNote() });
    await box();
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(h.save).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("with nobody to keep for, Done sends the note before the screen closes", async () => {
    // Held in memory only: a screen that went away inside the 3-second wait would lose it.
    await typed("Good meeting", { draftOwner: null });
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(order).toEqual(["save", "closed"]);
    expect(h.save.mock.calls[0][1]).toMatchObject({ newId: anId, content: doc(p("Good meeting")) });
  });

  it("Close and Escape go through the same flush", async () => {
    const view = await typed("Good meeting", { draftOwner: null });
    fireEvent.click(top("Close"));
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(order).toEqual(["save", "closed"]);
    view.unmount();
    order.length = 0;
    await typed("Second", { draftOwner: null });
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(2));
    expect(order).toEqual(["save", "closed"]);
  });

  it("a note waiting on the device closes: the text is kept there", async () => {
    h.save.mockRejectedValue(new TypeError("Failed to fetch"));
    const confirm = vi.spyOn(window, "confirm");
    await typed("Offline notes");
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
    expect(await storedNotes(OWNER, { dirty: true })).toHaveLength(1);
  });

  it("with no answer, Done closes within CLOSE_WAIT_MS with the note on the device, and the send lands behind it", async () => {
    let answer!: (v: unknown) => void;
    h.save.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const confirm = vi.spyOn(window, "confirm");
    await typed("At the farm");
    const pressed = Date.now();
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1), { timeout: CLOSE_WAIT_MS + 2_000 });
    expect(Date.now() - pressed).toBeGreaterThanOrEqual(CLOSE_WAIT_MS - 50);
    expect(confirm).not.toHaveBeenCalled();
    const [copy] = await storedNotes(OWNER, { dirty: true });
    expect(copy.doc).toEqual(doc(p("At the farm")));
    // The send was never given up: it lands, and the device's copy is the server's.
    await act(async () => answer({ ok: true, value: { noteId: copy.noteId, updatedAt: STAMP } }));
    await waitFor(async () => expect(await storedNotes(OWNER, { dirty: true })).toEqual([]));
  });

  it("a note held in memory only still waits for its send, past CLOSE_WAIT_MS", async () => {
    let answer!: (v: unknown) => void;
    h.save.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await typed("At the farm", { draftOwner: null });
    done();
    await new Promise((r) => setTimeout(r, CLOSE_WAIT_MS + 300));
    expect(spies.onClose).not.toHaveBeenCalled();
    expect(top("Done")).toBeDisabled();
    await act(async () => answer({ ok: true, value: { noteId: PLANNED, updatedAt: STAMP } }));
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
  }, 10_000);

  it("a note the device can't keep, not sent, asks before Close lets it go", async () => {
    h.save.mockRejectedValue(new TypeError("Failed to fetch"));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await typed("Offline notes", { draftOwner: null });
    fireEvent.click(top("Close"));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(NOT_KEPT));
    expect(spies.onClose).not.toHaveBeenCalled();
    expect(screenEl()).toBeInTheDocument();
    expect(await screen.findByText("Not saved yet · no signal")).toBeInTheDocument();
    confirm.mockReturnValue(true);
    fireEvent.click(top("Close"));
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
  });

  it("a refusal that won't clear: Close asks, with the reason, and lets the note go; it stays on the device", async () => {
    const SIGN_IN = "Sign in to write notes.";
    h.save.mockResolvedValue({ ok: false, error: SIGN_IN });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await typed("Notes from the farm");
    fireEvent.click(top("Close"));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(`${SIGN_IN} Your note is kept on this device. Close it anyway?`));
    // Cancel: the screen stays, and says why.
    expect(spies.onClose).not.toHaveBeenCalled();
    expect(await screen.findByText(SIGN_IN)).toBeInTheDocument();
    await waitFor(() => expect(top("Close")).toBeEnabled());
    // Escape asks the same, and so does Done; yes lets it go.
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(top("Done")).toBeEnabled());
    confirm.mockReturnValue(true);
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledTimes(3);
    expect((await storedNotes(OWNER, { dirty: true }))[0]?.doc).toEqual(doc(p("Notes from the farm")));
  });

  it("a refusal for a note held in memory only keeps the screen open and says why", async () => {
    h.save.mockResolvedValue({ ok: false, error: "Keep a note under 20,000 characters." });
    const confirm = vi.spyOn(window, "confirm");
    await typed("Too long", { draftOwner: null });
    done();
    expect(await screen.findByText("Keep a note under 20,000 characters.")).toBeInTheDocument();
    await waitFor(() => expect(top("Done")).toBeEnabled());
    expect(spies.onClose).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("an empty answer with text on screen drops nothing: the device holds it, so the screen goes", async () => {
    h.save.mockResolvedValue({ ok: false, error: EMPTY_NOTE });
    const confirm = vi.spyOn(window, "confirm");
    await typed("Something");
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
    expect((await storedNotes(OWNER, { dirty: true }))[0]?.doc).toEqual(doc(p("Something")));
  });

  it("an empty answer with text on screen and nobody to keep for asks before the screen goes", async () => {
    h.save.mockResolvedValue({ ok: false, error: EMPTY_NOTE });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await typed("Something", { draftOwner: null });
    done();
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(NOT_KEPT));
    expect(spies.onClose).not.toHaveBeenCalled();
  });

  it("when the device stops keeping, text typed after that is memory-only: Close asks though an older copy is there", async () => {
    h.save.mockRejectedValue(new TypeError("Failed to fetch"));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    write();
    const editor = await box();
    paste(editor, "First");
    await waitFor(async () => expect(await storedNotes(OWNER, { dirty: true })).toHaveLength(1));
    // The device is full from here on: what it holds can still be read, but nothing more is written.
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    paste(editor, " and second");
    fireEvent.click(top("Close"));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(NOT_KEPT));
    expect(spies.onClose).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(top("Close"));
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
  });

  it("writes and saves notes as before when the device won't keep them", async () => {
    globalThis.indexedDB = undefined as never;
    const confirm = vi.spyOn(window, "confirm");
    await typed("Good meeting");
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
    expect(h.save).toHaveBeenCalledWith("i1", { newId: anId, content: doc(p("Good meeting")), shareWithHost: false, template: null, owner: OWNER });
    expect(order).toEqual(["save", "closed"]);
  });

  it("Load that version: read-only until their version is on screen; a failed reload leaves it editable, the choices still there", async () => {
    h.save.mockResolvedValue({ ok: false, error: CHANGED_ELSEWHERE });
    let answer: (ok: boolean) => void = () => {};
    const onReload = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
    const view = await typed(" and more", { note: serverNote(), onReload });
    done();
    await screen.findByText(CHANGED_ELSEWHERE);
    await waitFor(() => expect(top("Done")).toBeEnabled());
    fireEvent.click(within(screenEl()).getByRole("button", { name: "Load that version" }));
    await waitFor(() => expect(onReload).toHaveBeenCalledTimes(1));
    // Read-only: the note is no longer a text field.
    await waitFor(() => expect(within(screenEl()).queryByRole("textbox", { name: "Note" })).toBeNull());
    expect(screenEl().querySelector('[contenteditable="true"]')).toBeNull();
    // The reload fails: editable again, and the conflict is still there to answer.
    await act(async () => answer(false));
    await waitFor(async () => expect(await box()).toHaveAttribute("contenteditable", "true"));
    expect(within(screenEl()).getByRole("button", { name: "Keep mine" })).toBeInTheDocument();
    expect((await storedNote(OWNER, SERVER_ID))?.dirty).toBe(true);
    // Tried again, and their version comes: it shows, and the device's copy goes.
    fireEvent.click(within(screenEl()).getByRole("button", { name: "Load that version" }));
    await waitFor(() => expect(onReload).toHaveBeenCalledTimes(2));
    view.again({ note: serverNote({ content: doc(p("Their text")), updatedAt: "2027-07-09T11:00:00.000Z" }), onReload });
    await act(async () => answer(true));
    await waitFor(() => expect(screen.queryByText(CHANGED_ELSEWHERE)).toBeNull());
    expect(await box()).toHaveTextContent("Their text");
    await waitFor(async () => expect(await box()).toHaveAttribute("contenteditable", "true"));
    expect(await storedNote(OWNER, SERVER_ID)).toBeNull();
  });

  it("after Load that version, Done closes without asking and sends nothing", async () => {
    h.save.mockResolvedValue({ ok: false, error: CHANGED_ELSEWHERE });
    const confirm = vi.spyOn(window, "confirm");
    await typed(" and more", { note: serverNote() });
    done();
    expect(await screen.findByText(CHANGED_ELSEWHERE)).toBeInTheDocument();
    fireEvent.click(within(screenEl()).getByRole("button", { name: "Load that version" }));
    await waitFor(() => expect(screen.queryByText(CHANGED_ELSEWHERE)).toBeNull());
    expect(await box()).toHaveTextContent("Saved text");
    expect(await storedNote(OWNER, SERVER_ID)).toBeNull();
    h.save.mockClear();
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
  });

  it("an empty new note closes and leaves nothing kept", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const view = write();
    await box();
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
    expect(await storedNotes(OWNER)).toEqual([]);
    // A blank copy the device was keeping (text typed and taken out again) goes too.
    view.unmount();
    await keepNote(kept({ doc: doc({ type: "paragraph" }) }));
    spies.onClose.mockClear();
    write();
    await box();
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(h.save).not.toHaveBeenCalled();
    expect(await storedNotes(OWNER)).toEqual([]);
  });

  it("a saved note emptied closes with the server keeping its last saved text, and the device keeps nothing", async () => {
    await keepNote(kept({ noteId: SERVER_ID, isNew: false, baseUpdatedAt: STAMP, doc: doc({ type: "paragraph" }) }));
    write({ note: serverNote() });
    await box();
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(h.save).not.toHaveBeenCalled();
    expect(await storedNote(OWNER, SERVER_ID)).toBeNull();
  });

  it("doesn't leave twice when Done is pressed again while it is saving", async () => {
    let answer!: (v: unknown) => void;
    h.save.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await typed("Slow");
    done();
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(top("Done")).toBeDisabled();
    expect(top("Close")).toBeDisabled();
    await act(async () => answer({ ok: true, value: { noteId: PLANNED, updatedAt: STAMP } }));
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
  });
});

describe("NoteWriter: photos", () => {
  const file = new File(["x"], "board.jpg", { type: "image/jpeg" });
  const fileInput = () => document.querySelector("input[type='file']") as HTMLInputElement;

  it("Photo opens the photo picker, and the photos' own Add photos button gives way", async () => {
    write();
    await box();
    const pick = vi.spyOn(fileInput(), "click").mockImplementation(() => {});
    expect(screen.queryByRole("button", { name: "Add photos" })).toBeNull();
    fireEvent.click(within(footer()).getByRole("button", { name: "Photo" }));
    expect(pick).toHaveBeenCalledTimes(1);
  });

  it("the first photo on a new note creates it with expectPhotos, then goes up under the id it got", async () => {
    await typed("Whiteboard");
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await waitFor(() => expect(h.upload).toHaveBeenCalledWith("n/ph1.jpg", "tok", expect.any(Blob)));
    expect(h.save).toHaveBeenCalledTimes(1);
    expect(h.save).toHaveBeenCalledWith("i1", { newId: anId, content: doc(p("Whiteboard")), shareWithHost: false, template: null, owner: OWNER, expectPhotos: true });
    const planned = h.save.mock.calls[0][1].newId;
    expect(h.uploads).toHaveBeenCalledWith(planned, [{ width: 1200, height: 900 }]);
    // The list is told, and a second photo needs no second creation.
    await waitFor(() => expect(spies.onChanged).toHaveBeenCalled());
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await waitFor(() => expect(h.upload).toHaveBeenCalledTimes(2));
    expect(h.save).toHaveBeenCalledTimes(1);
  });

  it("a photo first, before any text, still creates the note", async () => {
    write();
    await box();
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    expect(h.save).toHaveBeenCalledWith("i1", { newId: anId, content: doc({ type: "paragraph" }), shareWithHost: false, template: null, owner: OWNER, expectPhotos: true });
  });

  it("holds Done and Close while photos are uploading, and frees them after", async () => {
    let release!: () => void;
    h.upload.mockImplementation(() => new Promise<void>((resolve) => (release = resolve)));
    const confirm = vi.spyOn(window, "confirm");
    await typed("Whiteboard");
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await waitFor(() => expect(top("Done")).toBeDisabled());
    expect(top("Close")).toBeDisabled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(confirm).not.toHaveBeenCalled();
    expect(spies.onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    await act(async () => release());
    await waitFor(() => expect(top("Done")).toBeEnabled());
    expect(top("Close")).toBeEnabled();
  });

  it("keeps the typed text when the photo doesn't go up, and says so", async () => {
    h.save.mockRejectedValue(new TypeError("Failed to fetch"));
    await typed("Whiteboard");
    fireEvent.change(fileInput(), { target: { files: [file] } });
    expect(await screen.findByText("No signal? That didn't go through. Try again.")).toBeInTheDocument();
    expect(h.upload).not.toHaveBeenCalled();
    expect(await box()).toHaveTextContent("Whiteboard");
  });

  it("keeps the same editor when the list brings in the note its first photo made", async () => {
    const view = await typed("Whiteboard");
    const before = await box();
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    const planned = h.save.mock.calls[0][1].newId as string;
    // The list reloaded and has the note: the writer is handed it, and goes on as it was.
    paste(before, " more");
    view.again({ note: serverNote({ id: planned, content: doc(p("Whiteboard")), text: "Whiteboard", photos: [photo] }) });
    const after = await box();
    expect(after).toBe(before);
    expect(after).toHaveTextContent("Whiteboard more");
    expect(within(screenEl()).getByRole("button", { name: "Open photo 1" })).toBeInTheDocument();
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(h.save.mock.calls.at(-1)![1]).toMatchObject({ noteId: planned, content: doc(p("Whiteboard more")) });
  });
});

describe("NoteWriter: recording", () => {
  /** The take startTake gave, with the callbacks it was given. Stopping delivers its last part. */
  let take: { stop: ReturnType<typeof vi.fn> };
  const recorded = (): RecordedPart => ({
    takeId: TAKE, part: 1, blob: new Blob(["audio"], { type: "audio/mp4" }), mimeType: "audio/mp4", durationMs: 120_000, recordedAt: "2027-07-09T13:01:00.000Z",
  });
  async function record() {
    await act(async () => {
      fireEvent.click(within(footer()).getByRole("button", { name: "Record" }));
    });
    expect(within(footer()).getByRole("button", { name: "Stop" })).toBeInTheDocument();
  }

  beforeEach(() => {
    h.startTake.mockImplementation(async (opts: { onPart: (p: RecordedPart) => void; onStopped: (r: StopReason) => void }) => {
      const stop = vi.fn(async () => {
        order.push("stop");
        opts.onPart(recorded());
        opts.onStopped("stopped");
      });
      take = { stop };
      return { takeId: TAKE, startedAt: Date.now(), screenAwake: true, stop };
    });
    q.keepPart.mockImplementation(async (part) => {
      await Promise.resolve();
      order.push("kept");
      q.state.parts.push({ ...part, refused: null });
      q.changed();
    });
  });

  it("Close with a take running asks, stops it, then closes", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await typed("Good meeting");
    await record();
    fireEvent.click(top("Close"));
    expect(confirm).toHaveBeenLastCalledWith("Stop the recording and close?");
    // Cancel: still recording, still open.
    expect(take.stop).not.toHaveBeenCalled();
    expect(screenEl()).toBeInTheDocument();
    expect(within(footer()).getByRole("button", { name: "Stop" })).toBeInTheDocument();
    confirm.mockReturnValue(true);
    // Escape is Close too.
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    // The take stopped, and its last part was kept on the device, before the note was sent and the screen went.
    expect(order).toEqual(["stop", "kept", "save", "closed"]);
    expect(q.keepPart.mock.calls[0][0]).toMatchObject({ owner: OWNER, itemId: "i1", noteId: h.save.mock.calls[0][1].newId });
    expect(h.deleteNote).not.toHaveBeenCalled();
  });

  it("Done with a take running stops it first, without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    await typed("Good meeting");
    await record();
    // Recordings never hold Done.
    expect(top("Done")).toBeEnabled();
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
    expect(order).toEqual(["stop", "kept", "save", "closed"]);
  });

  /** A new note, a take recorded on this device, then Close; the note is opened again as "Continue your note" does. */
  async function recordOfflineAndClose({ stopFirst }: { stopFirst: boolean }) {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const first = write();
    await box();
    await record();
    if (stopFirst) {
      await act(async () => {
        fireEvent.click(within(footer()).getByRole("button", { name: "Stop" }));
      });
      await waitFor(() => expect(q.keepPart).toHaveBeenCalledTimes(1));
    }
    fireEvent.click(top("Close"));
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    // Asked about the take, and nothing else.
    expect(confirm).toHaveBeenCalledTimes(stopFirst ? 0 : 1);
    first.unmount();
    return q.keepPart.mock.calls[0][0].noteId as string;
  }

  it.each([
    ["a recording-only new note keeps its planned id after Close", true],
    ["Close while recording on a note with no text keeps its planned id too", false],
  ])("%s", async (_name, stopFirst) => {
    const planned = await recordOfflineAndClose({ stopFirst });
    expect(planned).toMatch(UUID_RE);
    // Nothing to send (its recording is only here): the device keeps the note blank, under that id.
    const keptNotes = await storedNotes(OWNER, { dirty: true });
    expect(keptNotes.map((n) => [n.noteId, n.isNew])).toEqual([[planned, true]]);
    expect(h.deleteNote).not.toHaveBeenCalled();
    // Reopened with no signal: the same note, so what comes next belongs to it.
    const onNoteId = vi.fn();
    write({ onNoteId });
    await box();
    await waitFor(() => expect(onNoteId).toHaveBeenCalledWith(planned));
    expect(onNoteId).not.toHaveBeenCalledWith(expect.not.stringContaining(planned));
    await record();
    await act(async () => {
      fireEvent.click(within(footer()).getByRole("button", { name: "Stop" }));
    });
    await waitFor(() => expect(q.keepPart).toHaveBeenCalledTimes(2));
    expect(q.keepPart.mock.calls[1][0].noteId).toBe(planned);
  });

  it("the server refusing a blank note whose recordings are only here is the same: the blank copy stays, nothing is asked", async () => {
    q.state.parts.push(waitingPart("w1"));
    await keepNote(kept({ doc: doc({ type: "paragraph" }) }));
    const confirm = vi.spyOn(window, "confirm");
    write();
    await box();
    await screen.findByText("1 recording waiting to upload from this computer");
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    // It was sent blank (the note has media here) and refused as an empty note.
    expect(h.save.mock.calls[0][1]).toMatchObject({ newId: PLANNED, content: doc({ type: "paragraph" }) });
    expect(confirm).not.toHaveBeenCalled();
    expect((await storedNotes(OWNER, { dirty: true })).map((n) => [n.noteId, n.isNew])).toEqual([[PLANNED, true]]);
  });

  it("a blank new note with recordings here keeps its copy with no signal at all too, and asks nothing", async () => {
    h.save.mockRejectedValue(new TypeError("Failed to fetch"));
    q.state.parts.push(waitingPart("w1"));
    await keepNote(kept({ doc: doc({ type: "paragraph" }) }));
    const confirm = vi.spyOn(window, "confirm");
    write();
    await box();
    await screen.findByText("1 recording waiting to upload from this computer");
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
    expect((await storedNotes(OWNER, { dirty: true })).map((n) => [n.noteId, n.isNew])).toEqual([[PLANNED, true]]);
  });

  it("Delete while a take is running stops it first, then deletes the note with the part just kept", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    write({ note: serverNote() });
    await box();
    await record();
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    await waitFor(() => expect(spies.onDeleted).toHaveBeenCalledWith(SERVER_ID));
    expect(take.stop).toHaveBeenCalled();
    expect(order.slice(0, 2)).toEqual(["stop", "kept"]);
    // The part just kept went with the note, and nothing was saved.
    expect(q.dropNoteParts).toHaveBeenCalledWith(OWNER, SERVER_ID);
    expect(q.state.parts).toEqual([]);
    expect(h.save).not.toHaveBeenCalled();
  });

  it("stays on the screen, with the reason by Record, when the last part can't be kept", async () => {
    q.keepPart.mockRejectedValue(new Error("NO_STORAGE"));
    await typed("Good meeting");
    await record();
    done();
    expect(await screen.findByText("This phone can't keep recordings. Free some space, or try another browser.")).toBeInTheDocument();
    expect(spies.onClose).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
  });

  it("shows the note's recordings and this device's waiting ones, with Try again", async () => {
    q.state.parts.push(waitingPart("w1", { noteId: SERVER_ID, takeId: "t-later", part: 1, recordedAt: "2027-07-09T14:00:00.000Z" }));
    write({ note: serverNote({ recordings: [serverPart()] }) });
    await box();
    expect(within(screenEl()).getByLabelText("Recording")).toHaveAttribute("src", "https://s/r1.m4a?token=a");
    const notice = await within(screenEl()).findByText("1 recording waiting to upload from this computer");
    expect(notice).toBeInTheDocument();
    fireEvent.click(within(screenEl()).getByRole("button", { name: "Try again" }));
    expect(q.flushQueue).toHaveBeenLastCalledWith(OWNER);
    expect(q.flushQueue).toHaveBeenCalled();
  });
});

describe("NoteWriter: More", () => {
  it("has no Delete on a note that is only here, and has it once the server has the note", async () => {
    const view = write();
    await box();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    view.unmount();
    write({ note: serverNote() });
    await box();
    fireEvent.click(top("More"));
    expect(within(screenEl()).getByRole("menuitem", { name: "Delete this note" })).toBeInTheDocument();
  });

  it("has Delete for a new note once this device has recordings for it", async () => {
    q.state.parts.push(waitingPart("w1"));
    await keepNote(kept());
    write();
    await box();
    fireEvent.click(await screen.findByRole("button", { name: "More" }));
    expect(screen.getByRole("menuitem", { name: "Delete this note" })).toBeInTheDocument();
  });

  it("More → Delete this note asks, deletes, and drops the device's copy", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    q.state.parts.push(waitingPart("w1", { noteId: SERVER_ID }));
    await keepNote(kept({ noteId: SERVER_ID, isNew: false, baseUpdatedAt: STAMP, doc: doc(p("Edited offline")) }));
    write({ note: serverNote({ photos: [photo], recordings: [serverPart()] }) });
    await box();
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    expect(confirm).toHaveBeenLastCalledWith("Delete this note, its photos and recordings?");
    // Not confirmed: nothing goes.
    expect(h.deleteNote).not.toHaveBeenCalled();
    expect(q.dropNoteParts).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    await waitFor(() => expect(spies.onDeleted).toHaveBeenCalledWith(SERVER_ID));
    expect(h.deleteNote).toHaveBeenCalledWith(SERVER_ID);
    // The device's waiting parts first, then an upload under way ends, then the server is asked.
    expect(q.dropNoteParts).toHaveBeenCalledWith(OWNER, SERVER_ID);
    expect(q.dropNoteParts.mock.invocationCallOrder[0]).toBeLessThan(q.flushSettled.mock.invocationCallOrder[0]);
    expect(q.flushSettled.mock.invocationCallOrder.at(-1)!).toBeLessThan(h.deleteNote.mock.invocationCallOrder[0]);
    expect(q.state.parts).toEqual([]);
    expect(await storedNote(OWNER, SERVER_ID)).toBeNull();
    // Deleting is not a save.
    expect(h.save).not.toHaveBeenCalled();
  });

  it("deleting a note that is only on this device, with no signal, drops it here and counts it done", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteNote.mockRejectedValue(new TypeError("Failed to fetch"));
    q.state.parts.push(waitingPart("w1"));
    await keepNote(kept());
    write();
    await box();
    fireEvent.click(await screen.findByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    await waitFor(() => expect(spies.onDeleted).toHaveBeenCalledWith(PLANNED));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(q.state.parts).toEqual([]);
    expect(await storedNote(OWNER, PLANNED)).toBeNull();
  });

  it("deleting a new note an upload under way created waits for that upload, then deletes the note it made", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    let uploadEnds!: () => void;
    q.state.running = new Promise<void>((resolve) => (uploadEnds = resolve));
    q.state.parts.push(waitingPart("w1"));
    await keepNote(kept());
    write();
    await box();
    fireEvent.click(await screen.findByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    await waitFor(() => expect(q.dropNoteParts).toHaveBeenCalledWith(OWNER, PLANNED));
    await new Promise((r) => setTimeout(r, 20));
    expect(h.deleteNote).not.toHaveBeenCalled();
    uploadEnds();
    await waitFor(() => expect(h.deleteNote).toHaveBeenCalledWith(PLANNED));
    await waitFor(() => expect(spies.onDeleted).toHaveBeenCalledWith(PLANNED));
  });

  it("shows a message, not an unhandled rejection, when something fails while deleting", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    q.dropNoteParts.mockRejectedValue(new Error("boom"));
    write({ note: serverNote() });
    await box();
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(COPY_GENERIC);
    expect(spies.onDeleted).not.toHaveBeenCalled();
    expect(h.deleteNote).not.toHaveBeenCalled();
    expect(await box()).toHaveAttribute("contenteditable", "true");
  });

  it("asks only about what the note has", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    write({ note: serverNote() });
    await box();
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    expect(confirm).toHaveBeenLastCalledWith("Delete this note?");
  });

  it("keeps the note, with the reason, when the server won't delete it", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteNote.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    write({ note: serverNote() });
    await box();
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    expect(await screen.findByText("No signal? That didn't go through. Try again.")).toBeInTheDocument();
    expect(spies.onDeleted).not.toHaveBeenCalled();
    expect(screenEl()).toBeInTheDocument();
    // Still editable afterwards.
    expect(await box()).toHaveAttribute("contenteditable", "true");
  });

  it("counts a note the server no longer has as deleted", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteNote.mockResolvedValue({ ok: false, error: "That note is no longer there. Reload the page." });
    write({ note: serverNote() });
    await box();
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    await waitFor(() => expect(spies.onDeleted).toHaveBeenCalledWith(SERVER_ID));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("NoteWriter: opening", () => {
  it("continues a note kept on the device under its id, with its text", async () => {
    await keepNote(kept());
    write();
    expect(await box()).toHaveTextContent("Typed offline");
    expect(await screen.findByText(/Saved on this .* · uploads when there's signal/)).toBeInTheDocument();
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(h.save.mock.calls[0][1]).toEqual({ newId: PLANNED, content: doc(p("Typed offline")), shareWithHost: false, template: null, owner: OWNER });
  });

  it("adopts a draft an older version kept in localStorage", async () => {
    localStorage.setItem(`trips:note-draft:${OWNER}:new:i1`, JSON.stringify({ doc: doc(p("Old draft")), template: null, noteId: PLANNED }));
    write();
    expect(await box()).toHaveTextContent("Old draft");
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalledTimes(1));
    expect(h.save.mock.calls[0][1]).toMatchObject({ newId: PLANNED });
    expect(localStorage.getItem(`trips:note-draft:${OWNER}:new:i1`)).toBeNull();
  });

  it("tells the list which note it is writing, once it knows (the planned id, then the server's)", async () => {
    const onNoteId = vi.fn();
    await keepNote(kept());
    write({ onNoteId });
    await box();
    await waitFor(() => expect(onNoteId).toHaveBeenCalledWith(PLANNED));
    expect(onNoteId).not.toHaveBeenCalledWith(expect.not.stringMatching(UUID_RE));
  });
});


/** The page's width, for the 900 px query. */
function viewport(width: number) {
  vi.stubGlobal("matchMedia", (query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    return { matches: min ? width >= Number(min[1]) : false, media: query, addEventListener: () => {}, removeEventListener: () => {} };
  });
}
type Inner = HTMLElement & { editor: { commands: { setTextSelection(pos: number): boolean }; state: { doc: { descendants(f: (n: { isText: boolean; text?: string }, pos: number) => void): void }; selection: { $from: { parent: { textContent: string } } } } } };
/** Puts the cursor in the text that holds `text`. */
async function cursorIn(text: string) {
  const editor = ((await box()) as Inner).editor;
  let at = -1;
  editor.state.doc.descendants((n, pos) => {
    if (n.isText && n.text === text) at = pos + 1;
  });
  act(() => void editor.commands.setTextSelection(at));
  return editor;
}
const headings = () => within(screenEl()).getAllByRole("heading", { level: 2 }).map((x) => x.textContent);
const TWO = doc(p("Lead text"), h2("Quality"), p("Screen 17"), h2("Next steps"), p("Send samples"));
const twoNote = () => serverNote({ content: TWO, text: "Lead text\nQuality\nScreen 17\nNext steps\nSend samples" });

describe("NoteWriter: sections", () => {
  it("at 390 px has the chips and the type inside More; at 1024 px it has the side list and the type in the top bar", async () => {
    viewport(390);
    const narrow = write({ note: twoNote() });
    await box();
    const strip = screenEl().querySelector("[data-note-strip]") as HTMLElement;
    expect(within(strip).getByRole("button", { name: "Quality" })).toBeInTheDocument();
    expect(within(strip).getByRole("button", { name: "Add section" })).toBeInTheDocument();
    expect(screenEl().querySelector("[data-note-side]")).toBeNull();
    expect(within(screenEl()).queryByRole("button", { name: "Note type" })).toBeNull();
    expect(within(screenEl().querySelector("[data-note-status]") as HTMLElement).queryByRole("checkbox")).toBeNull();
    fireEvent.click(top("More"));
    expect(screen.getByRole("menuitemradio", { name: "Supplier visit" })).toBeInTheDocument();
    expect(screen.getByRole("menuitemcheckbox", { name: "Share with host" })).toBeInTheDocument();
    narrow.unmount();

    viewport(1024);
    write({ note: twoNote() });
    await box();
    const side = screenEl().querySelector("[data-note-side]") as HTMLElement;
    expect(within(side).getByRole("heading", { name: "Sections" })).toBeInTheDocument();
    expect(within(side).getByRole("button", { name: "Next steps" })).toBeInTheDocument();
    expect(screenEl().querySelector("[data-note-strip]")).toBeNull();
    expect(top("Note type")).toBeInTheDocument();
    expect(within(screenEl()).getByRole("checkbox", { name: "Share with host" })).toBeInTheDocument();
  });

  it("at 390 px Share with host in More goes with the note, and a type picked there fills it", async () => {
    viewport(390);
    write();
    await box();
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "SWOT" }));
    expect(headings()).toEqual(["Strengths", "Weaknesses", "Opportunities", "Threats"]);
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Share with host" }));
    fireEvent.click(top("More"));
    expect(screen.getByRole("menuitemcheckbox", { name: "Share with host" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "SWOT" }));
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalled());
    expect(h.save.mock.calls[0][1]).toMatchObject({ shareWithHost: true, template: "swot" });
  });

  it("moving a section changes the editor and what the session keeps, and one undo puts it back", async () => {
    viewport(1024);
    write({ note: twoNote() });
    const editor = await cursorIn("Screen 17");
    const side = screenEl().querySelector("[data-note-side]") as HTMLElement;
    // The cursor's section is marked.
    expect(within(side).getByRole("button", { name: "Quality" })).toHaveAttribute("aria-current", "true");
    fireEvent.click(within(within(side).getByRole("button", { name: "Quality" }).closest("li") as HTMLElement).getByRole("button", { name: "Section options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    expect(headings()).toEqual(["Next steps", "Quality"]);
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalled());
    const sent = h.save.mock.calls.at(-1)![1] as { content: NoteDoc };
    expect(sent.content).toEqual(doc(p("Lead text"), h2("Next steps"), p("Send samples"), h2("Quality"), p("Screen 17")));
    expect(editor).toBeDefined();
  });

  it("a move works from what the editor holds now: typing the writer has not heard of is not lost", async () => {
    viewport(1024);
    write({ note: twoNote() });
    const editor = (await box()) as Inner & { editor: { view: { dispatch(tr: unknown): void }; state: { tr: { insertText(t: string, p: number): { setMeta(k: string, v: boolean): unknown } } } } };
    // No update event, so the writer's own copy of the note is older than the editor's.
    act(() => editor.editor.view.dispatch(editor.editor.state.tr.insertText("Fresh ", 1).setMeta("preventUpdate", true)));
    fireEvent.click(within(within(screenEl().querySelector("[data-note-side]") as HTMLElement).getByRole("button", { name: "Quality" }).closest("li") as HTMLElement).getByRole("button", { name: "Section options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    expect(editor).toHaveTextContent("Fresh Lead text");
    expect(headings()).toEqual(["Next steps", "Quality"]);
  });

  it("a move keeps the same editor (no remount) and undo reverses it", async () => {
    viewport(1024);
    write({ note: twoNote() });
    const before = await box();
    fireEvent.click(within(within(screenEl().querySelector("[data-note-side]") as HTMLElement).getByRole("button", { name: "Quality" }).closest("li") as HTMLElement).getByRole("button", { name: "Section options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    expect(await box()).toBe(before);
    act(() => void (before as unknown as { editor: { commands: { undo(): boolean } } }).editor.commands.undo());
    expect(headings()).toEqual(["Quality", "Next steps"]);
  });

  it("jumping to a section puts the cursor at its heading and marks it", async () => {
    viewport(1024);
    write({ note: twoNote() });
    const editor = await cursorIn("Lead text");
    fireEvent.click(within(screenEl().querySelector("[data-note-side]") as HTMLElement).getByRole("button", { name: "Next steps" }));
    expect(editor.state.selection.$from.parent.textContent).toBe("Next steps");
    expect(within(screenEl().querySelector("[data-note-side]") as HTMLElement).getByRole("button", { name: "Next steps" })).toHaveAttribute("aria-current", "true");
  });

  const addAction = () => {
    fireEvent.click(within(screenEl().querySelector("[data-note-side]") as HTMLElement).getByRole("button", { name: "Add section" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Action items" }));
  };

  it("adding Action items after the section holding the cursor puts it right after that section", async () => {
    viewport(1024);
    write({ note: twoNote() });
    const editor = await cursorIn("Screen 17");
    addAction();
    expect(headings()).toEqual(["Quality", "Action items", "Next steps"]);
    expect(editor.state.selection.$from.parent.textContent).toBe("Action items");
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalled());
    const sent = h.save.mock.calls.at(-1)![1] as { content: NoteDoc };
    expect(sent.content.content!.map((b) => b.type)).toEqual(["paragraph", "heading", "paragraph", "heading", "taskList", "heading", "paragraph"]);
  });

  it("with the cursor in the lead text it goes at the end", async () => {
    viewport(1024);
    write({ note: twoNote() });
    await cursorIn("Lead text");
    addAction();
    expect(headings()).toEqual(["Quality", "Next steps", "Action items"]);
  });

  it("Crop estimate in the menu opens the panel and inserts nothing", async () => {
    viewport(1024);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
    try {
      write({ note: twoNote(), crop: { visitDay: "2026-12-14", companyName: "Cooxupé Santos" } });
      await box();
      expect(screen.queryByRole("region", { name: /Crop estimate/ })).toBeNull();
      fireEvent.click(within(screenEl().querySelector("[data-note-side]") as HTMLElement).getByRole("button", { name: "Add section" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Crop estimate" }));
      expect(within(screenEl()).getByRole("region", { name: "Crop estimate from Cooxupé Santos" })).toBeInTheDocument();
      expect(headings()).toEqual(["Quality", "Next steps"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("clients and a note the server doesn't have yet are not offered Crop estimate", async () => {
    viewport(1024);
    write({ note: twoNote() });
    await box();
    fireEvent.click(within(screenEl().querySelector("[data-note-side]") as HTMLElement).getByRole("button", { name: "Add section" }));
    expect(screen.queryByRole("menuitem", { name: "Crop estimate" })).toBeNull();
  });

  it("the type menu and the section controls are inert while the screen is closing", async () => {
    viewport(1024);
    let release!: (v: unknown) => void;
    h.save.mockImplementation(() => new Promise((r) => (release = r)));
    write({ note: twoNote() });
    await box();
    paste(await box(), " more");
    done();
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    const side = screenEl().querySelector("[data-note-side]") as HTMLElement;
    expect(top("Note type")).toBeDisabled();
    expect(within(side).getByRole("button", { name: "Add section" })).toBeDisabled();
    expect(within(side).queryByRole("button", { name: "Section options" })).toBeNull();
    expect(within(side).queryByRole("button", { name: /^Drag / })).toBeNull();
    await act(async () => release({ ok: true, value: { noteId: SERVER_ID, updatedAt: STAMP } }));
    await waitFor(() => expect(spies.onClose).toHaveBeenCalled());
  });

  it("before the note has opened, More has no note types and no Share with host, and neither does the wide top bar", async () => {
    // The device holds an unsent draft, and reading it is held back: the session is not ready.
    await keepNote(kept());
    const real = noteStore.storedNotes;
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    vi.spyOn(noteStore, "storedNotes").mockImplementation(async (...a) => (await held, real(...a)));
    for (const width of [390, 1024]) {
      viewport(width);
      const view = write();
      await act(async () => {});
      expect(within(screenEl()).queryByRole("button", { name: "More" })).toBeNull();
      expect(within(screenEl()).queryByRole("button", { name: "Note type" })).toBeNull();
      expect(within(screenEl()).queryByRole("checkbox", { name: "Share with host" })).toBeNull();
      view.unmount();
    }
    viewport(390);
    write();
    await act(async () => {});
    release();
    expect(await box()).toHaveTextContent("Typed offline");
    fireEvent.click(top("More"));
    expect(screen.getByRole("menuitemradio", { name: "SWOT" })).toBeInTheDocument();
    expect(screen.getByRole("menuitemcheckbox", { name: "Share with host" })).toBeInTheDocument();
  });

  it("a conflict has its own row under the top bar at every width, with its two buttons; Done stays in the bar", async () => {
    h.save.mockResolvedValue({ ok: false, error: CHANGED_ELSEWHERE });
    for (const width of [1024, 390]) {
      viewport(width);
      const view = await typed(" and more", { note: serverNote() });
      done();
      const line = await within(screenEl()).findByText(CHANGED_ELSEWHERE);
      const notice = screenEl().querySelector("[data-note-notice]") as HTMLElement;
      expect(notice).toContainElement(line);
      expect(within(notice).getByRole("button", { name: "Load that version" })).toBeInTheDocument();
      expect(within(notice).getByRole("button", { name: "Keep mine" })).toBeInTheDocument();
      const status = screenEl().querySelector("[data-note-status]") as HTMLElement;
      expect(status).not.toHaveTextContent(CHANGED_ELSEWHERE);
      expect(status.parentElement).toContainElement(top("Done"));
      await waitFor(() => expect(top("Done")).toBeEnabled());
      view.unmount();
    }
  });

  it("the short states stay in the bar", async () => {
    viewport(1024);
    write({ note: serverNote() });
    paste(await box(), " and more");
    expect(within(screenEl().querySelector("[data-note-status]") as HTMLElement).getByText("Saving…")).toBeInTheDocument();
    expect(screenEl().querySelector("[data-note-notice]")).toBeNull();
  });

  it("from 900 px the top bar reads Note type, Share with host, the save line, then Done and More", async () => {
    viewport(1024);
    write({ note: twoNote() });
    await box();
    const status = screenEl().querySelector("[data-note-status]")!;
    expect(status).toContainElement(top("Note type"));
    const share = within(screenEl()).getByRole("checkbox", { name: "Share with host" });
    const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(status).toContainElement(share);
    expect(follows(top("Note type"), share)).toBe(true);
    // In the bar's status block: the type, Share with host, and the save line (when it has something to say) last.
    const parts = Array.from(status.firstElementChild!.children);
    expect(parts[0]).toContainElement(top("Note type"));
    expect(parts[1]).toContainElement(share);
    expect(follows(status, top("Done"))).toBe(true);
    expect(follows(screenEl().querySelector("[aria-label^='Close']") ?? top("Close"), top("Note type"))).toBe(true);
  });
});

describe("NoteWriter: the live transcript", () => {
  const SECTIONED = doc(h2("Crop and volumes"), { type: "paragraph" }, h2("Quality"), { type: "paragraph" });
  const POINTS = [
    { section: "Quality", text: "Clean cups." },
    { section: "Logistics", text: "Ships from Santos in March." },
  ];
  const MIC = {} as MediaStream;
  let stream: LiveStreamOptions;
  let asked: { sections: string[]; lines: { text: string }[] }[];

  beforeEach(() => {
    asked = [];
    h.live.mockImplementation((o: LiveStreamOptions) => {
      stream = o;
      o.onStatus("listening");
      return {
        stop: () => {
          o.onEnd("r1");
          o.onOver();
        },
      };
    });
    h.startTake.mockImplementation(async (opts: { onPart: (p: RecordedPart) => void; onStopped: (r: StopReason) => void; onStream?: (s: MediaStream) => () => void }) => {
      const end = opts.onStream?.(MIC);
      const stop = vi.fn(async () => {
        end?.();
        opts.onStopped("stopped");
      });
      return { takeId: TAKE, startedAt: Date.now(), screenAwake: true, stop };
    });
    q.keepPart.mockResolvedValue(undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { body: string }) => {
        if (url !== "/api/visit-notes/live/points") return { ok: true, status: 200, json: async () => ({ status: "done", transcript: "typed" }) };
        asked.push(JSON.parse(init!.body));
        return { ok: true, status: 200, json: async () => ({ points: POINTS }) };
      }),
    );
  });

  async function record() {
    await act(async () => {
      fireEvent.click(within(footer()).getByRole("button", { name: "Record" }));
    });
    expect(stream).toMatchObject({ stream: MIC, itemId: "i1", into: "en" });
    act(() =>
      stream.onTokens("r1", Date.parse("2027-07-09T13:00:00Z"), [
        { text: "As xícaras estavam limpas.", is_final: true, language: "pt", speaker: "1", translation_status: "original" },
        { text: "The cups were clean.", is_final: true, language: "en", source_language: "pt", translation_status: "translation" },
      ]),
    );
  }
  /** Records a little and stops: the points come at the end of the take. */
  async function recordAndHear() {
    await record();
    await act(async () => {
      fireEvent.click(within(footer()).getByRole("button", { name: "Stop" }));
    });
    await waitFor(() => expect(asked).toHaveLength(1));
    await act(async () => undefined);
  }
  const panel = () => screen.getByRole("region", { name: "Live transcript" });

  it("has no Live panel until a take starts, then shows what is said as it is said, with its translation", async () => {
    viewport(1024);
    write({ note: serverNote({ content: SECTIONED }) });
    await box();
    expect(screen.queryByRole("region", { name: "Live transcript" })).toBeNull();
    await record();
    expect(await within(panel()).findByText("As xícaras estavam limpas.")).toBeInTheDocument();
    expect(within(panel()).getByText("The cups were clean.")).toBeInTheDocument();
    expect(within(panel()).getByRole("status")).toHaveTextContent("Listening…");
    expect(screenEl().querySelector("[data-note-aside]")).toContainElement(panel());
  });

  it("looks for points under the note's sections", async () => {
    viewport(1024);
    write({ note: serverNote({ content: SECTIONED }) });
    await box();
    await recordAndHear();
    expect(asked[0].sections).toEqual(["Crop and volumes", "Quality"]);
    expect(asked[0].lines).toEqual([{ speaker: "1", lang: "pt", text: "As xícaras estavam limpas.", translation: "The cups were clean." }]);
  });

  it("another language picked while recording is heard on the same microphone", async () => {
    viewport(1024);
    write({ note: serverNote({ content: SECTIONED }) });
    await box();
    await record();
    fireEvent.change(within(panel()).getByRole("combobox", { name: "Translate into" }), { target: { value: "es" } });
    expect(h.live).toHaveBeenCalledTimes(2);
    expect(stream).toMatchObject({ stream: MIC, into: "es" });
    expect(within(panel()).getByText("The cups were clean.")).toBeInTheDocument();
  });

  it("deleting the note takes its live text off the device", async () => {
    viewport(1024);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteNote.mockResolvedValue({ ok: true });
    write({ note: serverNote({ content: SECTIONED }) });
    await box();
    await recordAndHear();
    await waitFor(async () => expect((await readLive(OWNER, SERVER_ID))?.lines).toHaveLength(1));
    fireEvent.click(top("More"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    await waitFor(() => expect(spies.onDeleted).toHaveBeenCalledWith(SERVER_ID));
    await waitFor(async () => expect(await readLive(OWNER, SERVER_ID)).toBeNull());
  });

  it("Add puts a point at the end of its section, and one with no section in a new one; nothing goes in by itself", async () => {
    viewport(1024);
    write({ note: serverNote({ content: SECTIONED }) });
    await box();
    await recordAndHear();
    fireEvent.click(await within(panel()).findByRole("tab", { name: /Suggestions · 2/ }));
    expect(await box()).not.toHaveTextContent("Clean cups.");
    const quality = within(panel()).getByText("Clean cups.").closest("li")!;
    fireEvent.click(within(quality).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(within(panel()).queryByText("Clean cups.")).toBeNull());
    fireEvent.click(within(panel()).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(within(panel()).getByRole("tab", { name: "Suggestions" })).toBeInTheDocument());
    done();
    await waitFor(() => expect(spies.onClose).toHaveBeenCalled());
    const bullets = (...texts: string[]): NoteDoc => ({ type: "bulletList", content: texts.map((t) => ({ type: "listItem", content: [p(t)] })) });
    // The editor keeps an empty line after a list that ends the note, to type under it.
    expect(h.save.mock.calls.at(-1)![1].content).toEqual(
      doc(h2("Crop and volumes"), { type: "paragraph" }, h2("Quality"), bullets("Clean cups."), { type: "paragraph" }, h2("Logistics"), bullets("Ships from Santos in March."), { type: "paragraph" }),
    );
  });

  it("× drops a point without touching the note", async () => {
    viewport(1024);
    write({ note: serverNote({ content: SECTIONED }) });
    await box();
    await recordAndHear();
    fireEvent.click(await within(panel()).findByRole("tab", { name: /Suggestions/ }));
    fireEvent.click(within(panel()).getByRole("button", { name: "Drop: Clean cups." }));
    expect(within(panel()).queryByText("Clean cups.")).toBeNull();
    expect(within(panel()).getByRole("tab", { name: /Suggestions · 1/ })).toBeInTheDocument();
    expect(await box()).not.toHaveTextContent("Clean cups.");
  });

  it("from 900 px Hide puts it away and Live, by Record, brings it back", async () => {
    viewport(1024);
    write({ note: serverNote({ content: SECTIONED }) });
    await box();
    await recordAndHear();
    expect(within(footer()).queryByRole("button", { name: /^Live/ })).toBeNull();
    fireEvent.click(within(panel()).getByRole("button", { name: "Hide" }));
    expect(screen.queryByRole("region", { name: "Live transcript" })).toBeNull();
    fireEvent.click(within(footer()).getByRole("button", { name: "Live · 2" }));
    expect(panel()).toBeInTheDocument();
  });

  it("on a phone it is a sheet, opened by Live and closed by its Close", async () => {
    viewport(390);
    write({ note: serverNote({ content: SECTIONED }) });
    await box();
    await recordAndHear();
    expect(screen.queryByRole("region", { name: "Live transcript" })).toBeNull();
    fireEvent.click(within(footer()).getByRole("button", { name: "Live · 2" }));
    expect(screenEl().querySelector("[data-note-aside]")).toBeNull();
    expect(within(panel()).getByText("The cups were clean.")).toBeInTheDocument();
    fireEvent.click(within(panel()).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Live transcript" })).toBeNull();
  });
});

describe("NoteWriter: a meeting note", () => {
  const ANCHOR = "meeting:5f0e6d7c-8b9a-4c1d-9e2f-3a4b5c6d7e8f:2027-07-09";
  const DAY = { title: "Meeting", when: "Fri 9 Jul" };
  const meetingScreen = (name = "Meeting") => screen.getByRole("dialog", { name: `Meeting note: ${name}` });
  const searchReplies = (reply: () => unknown) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (String(url).startsWith("/api/companies/search") ? reply() : { ok: true, status: 200, json: async () => ({}) })),
    );

  it("asks what it was and who it was with, and Who can read in place of Share with host; it starts Wolthers only", async () => {
    write({ itemId: ANCHOR, visit: DAY, surface: "trip" });
    await box();
    const bar = meetingScreen().querySelector("[data-note-status]") as HTMLElement;
    expect(within(bar).queryByRole("checkbox", { name: "Share with host" })).toBeNull();
    expect(within(bar).getByRole("combobox", { name: "Who can read" })).toHaveValue("staff");
    expect(screen.getByRole("textbox", { name: "What was it?" })).toHaveValue("");
    expect(screen.getByRole("searchbox", { name: "With" })).toHaveValue("");
  });

  it("a visit note has neither", async () => {
    write();
    await box();
    expect(screen.queryByRole("textbox", { name: "What was it?" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Who can read" })).toBeNull();
  });

  it("sends its title, company and readers with the note, and the top bar takes the title", async () => {
    searchReplies(() => ({
      ok: true,
      status: 200,
      json: async () => ({ companies: [{ id: "c9", name: "Nordic Roasters AB", fantasyName: "Nordic", city: "Malmö", state: null, country: "Sweden" }] }),
    }));
    write({ itemId: ANCHOR, visit: DAY, surface: "trip" });
    paste(await box(), "Push them on the 17/18 screen");
    fireEvent.change(screen.getByRole("textbox", { name: "What was it?" }), { target: { value: "Dinner with the buyers" } });
    expect(meetingScreen("Dinner with the buyers")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "With" }), { target: { value: "nord" } });
    fireEvent.click(await within(await screen.findByRole("list", { name: "Companies found" })).findByRole("button", { name: /Nordic/ }));
    expect(screen.getByRole("button", { name: "Remove Nordic" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Who can read" }), { target: { value: "trip" } });
    fireEvent.click(within(meetingScreen("Dinner with the buyers")).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(spies.onClose).toHaveBeenCalled());
    expect(h.save).toHaveBeenCalledWith(ANCHOR, {
      newId: anId,
      content: doc(p("Push them on the 17/18 screen")),
      shareWithHost: true,
      template: null,
      owner: OWNER,
      meeting: { title: "Dinner with the buyers", companyId: "c9" },
    });
  });

  it("keeps the title and company on the device with the note", async () => {
    write({ itemId: ANCHOR, visit: DAY, surface: "trip", draftOwner: OWNER });
    paste(await box(), "Car to Varginha");
    fireEvent.change(screen.getByRole("textbox", { name: "What was it?" }), { target: { value: "Car to Varginha" } });
    await waitFor(async () => expect((await storedNotes(OWNER))[0]?.meeting).toEqual({ title: "Car to Varginha", companyId: null, companyName: null }));
  });

  it("with no signal, the company search says so, and the note goes on without one", async () => {
    searchReplies(() => {
      throw new TypeError("Failed to fetch");
    });
    write({ itemId: ANCHOR, visit: DAY, surface: "trip" });
    await box();
    fireEvent.change(screen.getByRole("searchbox", { name: "With" }), { target: { value: "cooxupe" } });
    expect(await screen.findByText("No signal to search. Add the company later.")).toBeInTheDocument();
  });
});
