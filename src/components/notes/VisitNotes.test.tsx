import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { UUID_RE } from "@/lib/notes/ids";
import type { NoteDoc, VisitNote } from "@/lib/notes/types";
import { templateById } from "@/lib/notes/templates";

const h = vi.hoisted(() => ({
  save: vi.fn(),
  deleteNote: vi.fn(),
  uploads: vi.fn(),
  deletePhoto: vi.fn(),
  setTranscript: vi.fn(),
  resize: vi.fn(),
  upload: vi.fn(),
  addCrop: vi.fn(),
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

import VisitNotes from "./VisitNotes";

const NO_SIGNAL = "No signal? The photo didn't upload. Your text is still here — try again.";
/** A note's id as the server gives it back. */
const SERVER_ID = "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f";

const doc = (...content: NoteDoc[]): NoteDoc => ({ type: "doc", content });
const p = (text: string): NoteDoc => ({ type: "paragraph", content: [{ type: "text", text }] });

const note = (id: string, extra: Partial<VisitNote> = {}): VisitNote => ({
  id,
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

/** Whose drafts, as the server gives it (draftOwnerOf). */
const OWNER = "a1b2c3d4e5f60718";
const VISIT = { title: "Cooxupé", when: "Tue 6 Jul · 14:00–16:30" };
function show(props: Partial<Parameters<typeof VisitNotes>[0]> = {}) {
  return render(<VisitNotes itemId="i1" tripKey="RIC-DEC26" initial={[]} canWrite surface="calendar" draftOwner={OWNER} visit={VISIT} {...props} />);
}

const cards = () => screen.getAllByRole("article");
const composerBox = () => screen.getByRole("textbox", { name: "Note" });
const noteScreen = () => screen.getByRole("dialog", { name: "Note on Cooxupé" });
/** A new note's id, chosen on the phone. */
const anId = expect.stringMatching(UUID_RE);
/** Opens the note screen; its editor loads on its own, after the page. */
function openComposer() {
  fireEvent.click(screen.getByRole("button", { name: "Add a note" }));
  return screen.findByRole("textbox", { name: "Note" });
}

beforeEach(() => {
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
  h.save.mockResolvedValue({ ok: true, value: { noteId: "n-new" } });
  h.deleteNote.mockResolvedValue({ ok: true });
  h.deletePhoto.mockResolvedValue({ ok: true });
  h.resize.mockResolvedValue({ blob: new Blob(["x"]), width: 1200, height: 900 });
  h.uploads.mockResolvedValue({ ok: true, value: [{ photoId: "ph1", path: "n-new/ph1.jpg", token: "tok" }] });
  h.upload.mockResolvedValue(undefined);
  h.addCrop.mockResolvedValue({ ok: true, value: { addedAt: "2026-12-14T17:00:00Z" } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("VisitNotes: the list", () => {
  it("lists notes newest first, each with author, time and, if shared, the Shared with host tag", () => {
    show({ initial: [OLDER, NEWER] });
    expect(screen.getByRole("heading", { name: "Notes" })).toBeInTheDocument();
    const [first, second] = cards();
    expect(within(first).getByText("Bob")).toBeInTheDocument();
    // Times are on the trip's clock (São Paulo by default), the same on the server and in the browser.
    expect(within(first).getByText("8 Jul 2027, 06:30")).toBeInTheDocument();
    expect(within(first).queryByText("Shared with host")).toBeNull();
    expect(within(first).getByText("Text of newer")).toBeInTheDocument();
    expect(within(second).getByText("Ann")).toBeInTheDocument();
    expect(within(second).getByText("7 Jul 2027, 10:05")).toBeInTheDocument();
    expect(within(second).getByText("Shared with host")).toBeInTheDocument();
  });

  it("shows times on the clock it is given", () => {
    show({ initial: [OLDER], timeZone: "Europe/Amsterdam" });
    expect(screen.getByText("7 Jul 2027, 15:05")).toBeInTheDocument();
  });

  it("shows own notes with Edit and Delete, others' with Delete only when allowed", () => {
    show({ initial: [MINE, STAFF_SEES, NEWER] });
    const [mine, theirs, plain] = cards();
    expect(within(mine).getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(within(mine).getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(within(theirs).queryByRole("button", { name: "Edit" })).toBeNull();
    expect(within(theirs).getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(within(plain).queryByRole("button", { name: "Edit" })).toBeNull();
    expect(within(plain).queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("shows a note's photos with their reading status", () => {
    show({ initial: [note("ph", { photos: [{ id: "p1", url: "https://s/p1.jpg", thumbUrl: null, width: 1, height: 1, transcript: null, status: "pending" }] })] });
    expect(within(cards()[0]).getByText("Reading…")).toBeInTheDocument();
  });

  it("reloads every 15 seconds while a photo is still being read, and stops once none is", async () => {
    vi.useFakeTimers();
    try {
      const pending = { id: "p1", url: "https://s/p1.jpg", thumbUrl: null, width: 1, height: 1, transcript: null, status: "pending" as const };
      listDefault = { notes: [note("ph", { photos: [{ ...pending, status: "done", transcript: "Safra 26/27" }] })], canWrite: true };
      show({ initial: [note("ph", { photos: [pending] })] });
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

  it("offers no composer to someone who can't write, and says when there are no notes", () => {
    show({ canWrite: false });
    expect(screen.queryByRole("button", { name: "Add a note" })).toBeNull();
    expect(screen.getByText("No notes yet.")).toBeInTheDocument();
  });

  it("uses the trip page's colours on the trip surface", () => {
    show({ initial: [OLDER], surface: "trip" });
    const section = screen.getByRole("region", { name: "Notes" });
    expect(section.innerHTML).toContain("it-");
    expect(section.innerHTML).not.toContain("cal-");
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
  const MINE_PLAIN = note("plain", { mine: true, canEdit: true, canDelete: true, createdAt: "2027-07-09T10:00:00Z" });

  it("keeps a photo's links across reloads, so the browser doesn't fetch it again", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const first = signed("p1", "a");
    // Each reload signs every link again, with a new token.
    listReplies.push({ notes: [note("ph", { photos: [signed("p1", "b"), signed("p2", "b")] })], canWrite: true });
    show({ initial: [MINE_PLAIN, note("ph", { photos: [first, { ...signed("p2", "a"), thumbUrl: null }] })] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(thumbOf(1)).toHaveAttribute("src", first.thumbUrl);
    fireEvent.click(screen.getByRole("button", { name: "Open photo 1" }));
    expect(within(screen.getByRole("dialog", { name: "Photo 1" })).getByRole("img")).toHaveAttribute("src", first.url);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    // A thumbnail that wasn't there before is taken.
    expect(thumbOf(2)).toHaveAttribute("src", "https://s/p2.thumb.jpg?token=b");
  });

  it("reloads once with fresh links when a photo's link has expired", async () => {
    listReplies.push({ notes: [note("ph", { photos: [signed("p1", "fresh")] })], canWrite: true });
    show({ initial: [note("ph", { photos: [signed("p1", "old")] })] });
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
    fireEvent.error(thumbOf(1)!);
    fireEvent.error(thumbOf(2)!);
    expect(listCalls()).toHaveLength(1);
    await act(async () => answer({ ok: true, status: 200, json: async () => ({ notes: [note("ph", { photos: [signed("p1", "new"), signed("p2", "new")] })], canWrite: true }) }));
    await waitFor(() => expect(thumbOf(2)).toHaveAttribute("src", "https://s/p2.thumb.jpg?token=new"));
  });
});

describe("VisitNotes: writing a note", () => {
  it("offers Start from a template on an empty note; SWOT fills it with the SWOT headings", async () => {
    show();
    await openComposer();
    const picker = screen.getByRole("combobox", { name: "Start from a template" });
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toContain("SWOT");
    fireEvent.change(picker, { target: { value: "swot" } });
    expect(within(composerBox()).getAllByRole("heading", { level: 2 }).map((x) => x.textContent)).toEqual([
      "Strengths", "Weaknesses", "Opportunities", "Threats",
    ]);
    // No longer empty, so no template offer.
    expect(screen.queryByRole("combobox", { name: "Start from a template" })).toBeNull();
  });

  it("saves the SWOT doc with its template id", async () => {
    show();
    await openComposer();
    fireEvent.change(screen.getByRole("combobox", { name: "Start from a template" }), { target: { value: "swot" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(h.save).toHaveBeenCalledWith("i1", { newId: anId, content: templateById("swot")!.doc, shareWithHost: false, template: "swot" });
  });

  it("has Share with host unticked by default and sends it as shareWithHost", async () => {
    show();
    paste(await openComposer(), "Good meeting");
    const share = screen.getByRole("checkbox", { name: "Share with host" });
    expect(share).not.toBeChecked();
    fireEvent.click(share);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(h.save.mock.calls[0][1]).toMatchObject({ shareWithHost: true });
  });

  it("saves the editor's doc, then reloads the list and closes the note screen", async () => {
    listReplies.push({ notes: [MINE], canWrite: true });
    show();
    paste(await openComposer(), "Good meeting");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalledWith("i1", { newId: anId, content: doc(p("Good meeting")), shareWithHost: false, template: null }));
    await waitFor(() => expect(within(cards()[0]).getByText("Text of mine")).toBeInTheDocument());
    expect(listCalls()[0]).toEqual(["/api/visit-notes?itemId=i1", { cache: "no-store" }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument();
  });

  it("keeps the text and shows the reason when saving fails", async () => {
    h.save.mockResolvedValue({ ok: false, error: "Keep a note under 20,000 characters." });
    show();
    paste(await openComposer(), "Long text");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Keep a note under 20,000 characters.")).toBeInTheDocument();
    expect(composerBox()).toHaveTextContent("Long text");
  });

  it("says there's no signal when saving can't reach the server, and keeps the text", async () => {
    h.save.mockRejectedValue(new TypeError("Failed to fetch"));
    show();
    paste(await openComposer(), "Field notes");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("No signal? That didn't go through. Try again.")).toBeInTheDocument();
    expect(composerBox()).toHaveTextContent("Field notes");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("says the note was saved when the list can't be reloaded", async () => {
    listReplies.push(new TypeError("Failed to fetch"));
    show({ initial: [NEWER] });
    paste(await openComposer(), "Good meeting");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved. Reload the page to see it.")).toBeInTheDocument();
    expect(cards()).toHaveLength(1);
  });

  it("disables Save on an empty note", async () => {
    show();
    await openComposer();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("Close keeps the typed note as a draft and closes without asking", async () => {
    const NEW_KEY = `trips:note-draft:${OWNER}:new:i1`;
    const confirm = vi.spyOn(window, "confirm");
    show();
    paste(await openComposer(), "Draft");
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Close" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    const kept = JSON.parse(localStorage.getItem(NEW_KEY)!);
    expect(JSON.stringify(kept.doc)).toContain("Draft");
    expect(kept.noteId).toMatch(UUID_RE);
    // It comes back through Continue your note; Escape is Close too.
    fireEvent.click(screen.getByRole("button", { name: "Continue your note" }));
    expect(await screen.findByRole("textbox", { name: "Note" })).toHaveTextContent("Draft");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
    // With its planned id.
    fireEvent.click(screen.getByRole("button", { name: "Continue your note" }));
    await screen.findByRole("textbox", { name: "Note" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(h.save.mock.calls[0][1]).toMatchObject({ newId: kept.noteId, content: doc(p("Draft")) });
    expect(h.deleteNote).not.toHaveBeenCalled();
  });

  it("closes an empty note without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    show();
    await openComposer();
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Close" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument();
  });
});

describe("VisitNotes: the note screen", () => {
  it("Add a note opens the note screen, not an inline composer", async () => {
    show({ initial: [NEWER] });
    const box = await openComposer();
    const dialog = noteScreen();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByText("Cooxupé")).toBeInTheDocument();
    expect(within(dialog).getByText("Tue 6 Jul · 14:00–16:30")).toBeInTheDocument();
    expect(dialog).toContainElement(box);
    expect(within(dialog).getByRole("combobox", { name: "Start from a template" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeInTheDocument();
    // Nothing of it in the Notes section: the list stays as it was.
    const section = screen.getByRole("region", { name: "Notes" });
    expect(section).not.toContainElement(dialog);
    expect(within(section).queryByRole("textbox")).toBeNull();
    expect(cards()).toHaveLength(1);
  });

  it("Edit opens the note screen", async () => {
    show({ initial: [MINE, NEWER] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
    const box = await screen.findByRole("textbox", { name: "Note" });
    expect(noteScreen()).toContainElement(box);
    expect(box).toHaveTextContent("Text of mine");
    expect(within(screen.getByRole("region", { name: "Notes" })).queryByRole("textbox")).toBeNull();
  });

  it("uses the trip page's colours on the trip surface", async () => {
    show({ surface: "trip" });
    await openComposer();
    expect(noteScreen().className).toContain("bg-it-card");
    expect(noteScreen().outerHTML).not.toContain("cal-");
  });

  it("keeps the editor's toolbar at the top of the screen's body while a long note scrolls", async () => {
    for (const surface of ["calendar", "trip"] as const) {
      const view = show({ surface });
      await openComposer();
      const toolbar = within(noteScreen()).getByRole("toolbar", { name: "Formatting" });
      expect(toolbar.className).toContain("sticky");
      expect(toolbar.className.split(" ")).toContain("top-0");
      view.unmount();
    }
  });

  it("leaves Escape to a photo opened from the screen, and stays open", () => {
    const confirm = vi.spyOn(window, "confirm");
    const photo = { id: "p1", url: "https://s/p1.jpg", thumbUrl: null, width: 1, height: 1, transcript: "typed", status: "done" as const };
    show({ initial: [{ ...MINE, photos: [photo] }] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Open photo 1" }));
    const viewer = screen.getByRole("dialog", { name: "Photo 1" });
    fireEvent.keyDown(within(viewer).getByRole("button", { name: "Close" }), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Photo 1" })).toBeNull();
    expect(noteScreen()).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("the planned id goes with the first save", async () => {
    show();
    paste(await openComposer(), "Good meeting");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    const sent = h.save.mock.calls[0][1];
    expect(sent.newId).toMatch(UUID_RE);
    expect(sent).not.toHaveProperty("noteId");
  });

  it("continue reuses the planned id", async () => {
    h.save.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const first = show();
    paste(await openComposer(), "Field notes");
    // No signal: the first save doesn't go through.
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("No signal? That didn't go through. Try again.")).toBeInTheDocument();
    const planned = h.save.mock.calls[0][1].newId as string;
    expect(planned).toMatch(UUID_RE);
    expect(JSON.parse(localStorage.getItem(`trips:note-draft:${OWNER}:new:i1`)!).noteId).toBe(planned);
    // The popover closes with the draft kept; the note is opened again later.
    first.unmount();
    show();
    fireEvent.click(screen.getByRole("button", { name: "Continue your note" }));
    expect(await screen.findByRole("textbox", { name: "Note" })).toHaveTextContent("Field notes");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2));
    expect(h.save.mock.calls[1][1]).toEqual({ newId: planned, content: doc(p("Field notes")), shareWithHost: false, template: null });
  });

  describe("a note the server already has under the planned id (its recordings went up first)", () => {
    const PLANNED = "6f1d2c3b-4a59-4e8f-9a7b-1c2d3e4f5a6b";
    const recording = { id: "r1", takeId: "t1", part: 1, url: null, mimeType: "audio/mp4", durationMs: 300_000, recordedAt: "2027-07-09T10:00:00Z", transcript: null, status: "pending" as const };
    const ON_SERVER = note(PLANNED, { content: doc(), text: "", mine: true, canEdit: true, canDelete: true, createdAt: "2027-07-09T10:05:00Z", recordings: [recording] });
    beforeEach(() => {
      localStorage.setItem(`trips:note-draft:${OWNER}:new:i1`, JSON.stringify({ doc: doc(p("Typed offline")), template: null, noteId: PLANNED }));
    });

    it("continue opens the note the server already has under the planned id", async () => {
      show({ initial: [ON_SERVER, NEWER] });
      fireEvent.click(screen.getByRole("button", { name: "Continue your note" }));
      const box = await screen.findByRole("textbox", { name: "Note" });
      expect(noteScreen()).toContainElement(box);
      expect(box).toHaveTextContent("Typed offline");
      // Not listed twice: the screen has it.
      expect(cards()).toHaveLength(1);
      expect(within(cards()[0]).getByText("Bob")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(h.save).toHaveBeenCalled());
      expect(h.save.mock.calls[0]).toEqual(["i1", { noteId: PLANNED, content: doc(p("Typed offline")), shareWithHost: false, template: null }]);
    });

    it("Edit on that note continues the typed note too", async () => {
      show({ initial: [ON_SERVER, NEWER] });
      fireEvent.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
      expect(await screen.findByRole("textbox", { name: "Note" })).toHaveTextContent("Typed offline");
      expect(cards()).toHaveLength(1);
    });

    it("Discard this note on a note already on the server asks with photos and recordings and deletes it", async () => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
      show({ initial: [ON_SERVER, NEWER] });
      fireEvent.click(screen.getByRole("button", { name: "Continue your note" }));
      await screen.findByRole("textbox", { name: "Note" });
      fireEvent.click(within(noteScreen()).getByRole("button", { name: "Discard this note" }));
      expect(confirm).toHaveBeenLastCalledWith("Discard this note, its photos and recordings?");
      expect(h.deleteNote).not.toHaveBeenCalled();
      expect(noteScreen()).toBeInTheDocument();
      confirm.mockReturnValue(true);
      fireEvent.click(within(noteScreen()).getByRole("button", { name: "Discard this note" }));
      await waitFor(() => expect(h.deleteNote).toHaveBeenCalledWith(PLANNED));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(localStorage.getItem(`trips:note-draft:${OWNER}:new:i1`)).toBeNull();
    });

    it("Close keeps the typed text over it, for Continue your note", async () => {
      show({ initial: [ON_SERVER, NEWER] });
      fireEvent.click(screen.getByRole("button", { name: "Continue your note" }));
      paste(await screen.findByRole("textbox", { name: "Note" }), "More ");
      fireEvent.click(within(noteScreen()).getByRole("button", { name: "Close" }));
      expect(h.deleteNote).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem(`trips:note-draft:${OWNER}:new:i1`)!)).toMatchObject({ noteId: PLANNED });
      fireEvent.click(screen.getByRole("button", { name: "Continue your note" }));
      expect(await screen.findByRole("textbox", { name: "Note" })).toHaveTextContent("More Typed offline");
    });
  });

  it("the bottom bar has Photo and Share with host, and Photo opens the photo picker", async () => {
    show();
    await openComposer();
    const footer = noteScreen().querySelector("[data-note-footer]") as HTMLElement;
    const photo = within(footer).getByRole("button", { name: "Photo" });
    expect(within(footer).getByRole("checkbox", { name: "Share with host" })).toBeInTheDocument();
    // The photos' own Add photos button gives way to the bar's Photo.
    expect(screen.queryByRole("button", { name: "Add photos" })).toBeNull();
    const input = document.querySelector("input[type='file']") as HTMLInputElement;
    const pick = vi.spyOn(input, "click").mockImplementation(() => {});
    fireEvent.click(photo);
    expect(pick).toHaveBeenCalledTimes(1);
  });
});

describe("VisitNotes: photos on a new note", () => {
  const file = new File(["x"], "board.jpg", { type: "image/jpeg" });
  const fileInput = () => document.querySelector("input[type='file']") as HTMLInputElement;

  it("saves the note first with expectPhotos, adds the photo, and then edits that note", async () => {
    show();
    paste(await openComposer(), "Whiteboard");
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await waitFor(() => expect(h.upload).toHaveBeenCalledWith("n-new/ph1.jpg", "tok", expect.any(Blob)));
    expect(h.save).toHaveBeenCalledTimes(1);
    expect(h.save).toHaveBeenCalledWith("i1", { newId: anId, content: doc(p("Whiteboard")), shareWithHost: false, template: null, expectPhotos: true });
    expect(h.uploads).toHaveBeenCalledWith("n-new", [{ width: 1200, height: 900 }]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/visit-notes/photos/ph1/read", { method: "POST" }));

    paste(composerBox(), " and more");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2));
    expect(h.save.mock.calls[1]).toEqual(["i1", { noteId: "n-new", content: doc(p("Whiteboard and more")), shareWithHost: false, template: null }]);
  });

  it("doesn't list the note being written while its photos go up", async () => {
    // Every reload now has the new note, with its photo.
    listDefault = {
      notes: [NEWER, note("n-new", { mine: true, canEdit: true, canDelete: true, photos: [{ id: "ph1", url: "https://s/ph1.jpg", thumbUrl: null, width: 1, height: 1, transcript: "typed", status: "done" }] })],
      canWrite: true,
    };
    show({ initial: [NEWER] });
    paste(await openComposer(), "Whiteboard");
    fireEvent.change(fileInput(), { target: { files: [file] } });
    // Reloads after the note was created, after the upload and after the read.
    await waitFor(() => expect(listCalls().length).toBeGreaterThanOrEqual(3));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Text of photo 1" })).toHaveValue("typed"));
    expect(cards()).toHaveLength(1);
    expect(within(cards()[0]).getByText("Bob")).toBeInTheDocument();
    expect(composerBox()).toHaveTextContent("Whiteboard");
  });

  it("holds Save and Close while photos are uploading, and frees them after", async () => {
    let finish!: () => void;
    h.upload.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    show();
    paste(await openComposer(), "Whiteboard");
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Discard this note" })).toBeDisabled();
    expect(screen.getByText("Uploading…")).toBeInTheDocument();
    await act(async () => finish());
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Close" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Discard this note" })).toBeEnabled();
    expect(screen.queryByText("Uploading…")).toBeNull();
  });

  it("frees Save and Close, with the text kept, when an upload has stalled for 60 seconds", async () => {
    h.upload.mockReturnValueOnce(new Promise<void>(() => {}));
    show();
    paste(await openComposer(), "Whiteboard");
    vi.useFakeTimers();
    try {
      fireEvent.change(fileInput(), { target: { files: [file] } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(59_000);
      });
      expect(screen.getByText(NO_SIGNAL)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Close" })).toBeEnabled();
      expect(composerBox()).toHaveTextContent("Whiteboard");
    } finally {
      vi.useRealTimers();
    }
  });

  it("Discard this note on a new note saved for its photos asks, deletes it and reloads", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    show();
    paste(await openComposer(), "Whiteboard");
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Discard this note" })).toBeEnabled());
    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Discard this note" }));
    expect(confirm).toHaveBeenLastCalledWith("Discard this note, its photos and recordings?");
    expect(h.deleteNote).not.toHaveBeenCalled();
    expect(composerBox()).toHaveTextContent("Whiteboard");

    confirm.mockReturnValue(true);
    const before = listCalls().length;
    fireEvent.click(screen.getByRole("button", { name: "Discard this note" }));
    await waitFor(() => expect(h.deleteNote).toHaveBeenCalledWith("n-new"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(listCalls().length).toBeGreaterThan(before);
  });

  it("Close on a new note its photo saved keeps it, and Continue your note opens it again", async () => {
    const confirm = vi.spyOn(window, "confirm");
    h.save.mockResolvedValue({ ok: true, value: { noteId: SERVER_ID } });
    const saved = note(SERVER_ID, { content: doc(p("Whiteboard")), text: "Whiteboard", mine: true, canEdit: true, canDelete: true, createdAt: "2027-07-09T12:00:00Z" });
    listDefault = { notes: [NEWER, saved], canWrite: true };
    show({ initial: [NEWER] });
    paste(await openComposer(), "Whiteboard");
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("button", { name: "Close" })).toBeEnabled());
    paste(composerBox(), "More ");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(h.deleteNote).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Continue your note" }));
    // (Where jsdom pastes depends on its caret; both pieces are there.)
    const box = await screen.findByRole("textbox", { name: "Note" });
    expect(box).toHaveTextContent("Whiteboard");
    expect(box).toHaveTextContent("More");
    expect(cards()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2));
    expect(h.save.mock.calls[1]).toEqual(["i1", { noteId: SERVER_ID, content: expect.anything(), shareWithHost: false, template: null }]);
    expect(JSON.stringify(h.save.mock.calls[1][1].content)).toContain("More");
  });

  it("keeps the typed text when the photo doesn't upload, and removes the photo's row", async () => {
    h.upload.mockRejectedValue(new Error("Failed to fetch"));
    show();
    paste(await openComposer(), "Notes from the cupping");
    fireEvent.change(fileInput(), { target: { files: [file] } });
    expect(await screen.findByText(NO_SIGNAL)).toBeInTheDocument();
    expect(h.deletePhoto).toHaveBeenCalledWith("ph1");
    expect(composerBox()).toHaveTextContent("Notes from the cupping");
  });
});

describe("VisitNotes: drafts kept through a reload", () => {
  const NEW_KEY = `trips:note-draft:${OWNER}:new:i1`;
  const file = new File(["x"], "board.jpg", { type: "image/jpeg" });
  const fileInput = () => document.querySelector("input[type='file']") as HTMLInputElement;

  it("keeps a new note's text and template, offers to continue it, and clears it once saved", async () => {
    const first = show();
    fireEvent.click(screen.getByRole("button", { name: "Add a note" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Start from a template" }), { target: { value: "swot" } });
    paste(await screen.findByRole("textbox", { name: "Note" }), "Strong team");
    // The tab is discarded (the camera opened) and the page loads again.
    first.unmount();
    show();
    fireEvent.click(screen.getByRole("button", { name: "Continue your note" }));
    const box = await screen.findByRole("textbox", { name: "Note" });
    expect(within(box).getAllByRole("heading", { level: 2 }).map((x) => x.textContent)).toEqual(["Strengths", "Weaknesses", "Opportunities", "Threats"]);
    expect(box).toHaveTextContent("Strong team");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(h.save.mock.calls[0][1]).toMatchObject({ template: "swot" });
    expect(JSON.stringify(h.save.mock.calls[0][1].content)).toContain("Strong team");
    await waitFor(() => expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument());
    expect(localStorage.getItem(NEW_KEY)).toBeNull();
  });

  it("keeps the draft when saving fails", async () => {
    h.save.mockRejectedValue(new TypeError("Failed to fetch"));
    show();
    paste(await openComposer(), "Field notes");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("No signal? That didn't go through. Try again.")).toBeInTheDocument();
    expect(localStorage.getItem(NEW_KEY)).toContain("Field notes");
  });

  it("Discard this note asks, then drops the draft", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    show();
    const box = await openComposer();
    // At the end of the screen's body, a quiet danger action.
    const discard = within(noteScreen()).getByRole("button", { name: "Discard this note" });
    expect(noteScreen().querySelector("[data-note-footer]")).not.toContainElement(discard);
    expect(box.compareDocumentPosition(discard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(discard.className).toContain("text-cal-error-ink");
    expect(discard.className).toContain("[@media(hover:none)]:min-h-11");
    paste(box, "Not this one");
    expect(localStorage.getItem(NEW_KEY)).toContain("Not this one");
    fireEvent.click(discard);
    expect(confirm).toHaveBeenLastCalledWith("Discard this note?");
    // Refused: the screen and the draft stay.
    expect(noteScreen()).toBeInTheDocument();
    expect(localStorage.getItem(NEW_KEY)).toContain("Not this one");
    confirm.mockReturnValue(true);
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Discard this note" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem(NEW_KEY)).toBeNull();
    expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(h.deleteNote).not.toHaveBeenCalled();
  });

  it("keeps no draft of a composer opened and left empty", async () => {
    const first = show();
    await openComposer();
    first.unmount();
    show();
    expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(localStorage.getItem(NEW_KEY)).toBeNull();
  });

  it("keeps the text of a closed popover too, for that visit only", async () => {
    const first = show();
    paste(await openComposer(), "Halfway");
    first.unmount();
    const other = show({ itemId: "i2" });
    expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument();
    other.unmount();
    show();
    expect(screen.getByRole("button", { name: "Continue your note" })).toBeInTheDocument();
  });

  it("keeps changes to a saved note under that note, through Close or a reload", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const first = show({ initial: [MINE] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
    paste(await screen.findByRole("textbox", { name: "Note" }), " and more");
    expect(localStorage.getItem(`trips:note-draft:${OWNER}:edit:mine`)).toContain("and more");
    // A new note's draft is a different thing.
    expect(localStorage.getItem(NEW_KEY)).toBeNull();
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Close" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem(`trips:note-draft:${OWNER}:edit:mine`)).toContain("and more");
    first.unmount();
    show({ initial: [MINE] });
    expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument();
    // The card shows the note as saved; the changes come back in the editor.
    expect(within(cards()[0]).getByText("Text of mine")).toBeInTheDocument();
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
    // (jsdom pastes where its caret is, at the start.)
    const box = await screen.findByRole("textbox", { name: "Note" });
    expect(box).toHaveTextContent("and more");
    expect(box).toHaveTextContent("Text of mine");
    // A restored change counts as a change.
    expect(within(noteScreen()).getByRole("button", { name: "Discard changes" })).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("keeps a new note's draft, with the id the server has it under, once its first photo has saved it, and clears it on Save", async () => {
    h.save.mockResolvedValue({ ok: true, value: { noteId: SERVER_ID } });
    show();
    paste(await openComposer(), "Whiteboard");
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    paste(composerBox(), " and more");
    // Still a new note, for Continue your note: under the visit, with the note's id.
    expect(JSON.parse(localStorage.getItem(NEW_KEY)!)).toMatchObject({ noteId: SERVER_ID });
    expect(localStorage.getItem(NEW_KEY)).toContain("Whiteboard and more");
    expect(localStorage.getItem(`trips:note-draft:${OWNER}:edit:${SERVER_ID}`)).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(localStorage.getItem(NEW_KEY)).toBeNull());
  });

  it("never gives one person's draft to the next one signed in on the same phone", async () => {
    const ann = show({ draftOwner: "aaaaaaaaaaaaaaaa", initial: [MINE] });
    paste(await openComposer(), "Ann's unsent note");
    ann.unmount();
    const annAgain = show({ draftOwner: "aaaaaaaaaaaaaaaa", initial: [MINE] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
    paste(await screen.findByRole("textbox", { name: "Note" }), "Ann's edit");
    expect(Object.keys({ ...localStorage }).sort()).toEqual(["trips:note-draft:aaaaaaaaaaaaaaaa:edit:mine", "trips:note-draft:aaaaaaaaaaaaaaaa:new:i1"]);
    annAgain.unmount();
    const bob = show({ draftOwner: "bbbbbbbbbbbbbbbb", initial: [MINE] });
    expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(await openComposer()).not.toHaveTextContent("Ann's unsent note");
    bob.unmount();
    show({ draftOwner: "bbbbbbbbbbbbbbbb", initial: [MINE] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("textbox", { name: "Note" })).not.toHaveTextContent("Ann's edit");
  });

  it("keeps no draft without knowing whose it would be", async () => {
    const first = show({ draftOwner: null });
    paste(await openComposer(), "Nobody's");
    expect(Object.keys({ ...localStorage })).toEqual([]);
    first.unmount();
    show({ draftOwner: null });
    expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument();
  });

  it("writes and saves notes as before when the phone won't keep a draft", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("QuotaExceededError");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("SecurityError");
    });
    show();
    paste(await openComposer(), "Good meeting");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalledWith("i1", { newId: anId, content: doc(p("Good meeting")), shareWithHost: false, template: null }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add a note" })).toBeInTheDocument());
  });
});

describe("VisitNotes: editing and deleting", () => {
  it("opens an own note on the note screen, and saves it under its id", async () => {
    show({ initial: [MINE, NEWER] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("textbox", { name: "Note" })).toHaveTextContent("Text of mine");
    paste(composerBox(), "!");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(h.save.mock.calls[0][0]).toBe("i1");
    expect(h.save.mock.calls[0][1]).toMatchObject({ noteId: "mine", shareWithHost: false });
    expect(h.save.mock.calls[0][1]).not.toHaveProperty("newId");
    expect(JSON.stringify(h.save.mock.calls[0][1].content)).toContain("Text of mine");
  });

  it("Discard changes appears only after a change and asks", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const EDIT_KEY = `trips:note-draft:${OWNER}:edit:mine`;
    show({ initial: [MINE] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
    const box = await screen.findByRole("textbox", { name: "Note" });
    expect(within(noteScreen()).queryByRole("button", { name: "Discard changes" })).toBeNull();
    expect(within(noteScreen()).queryByRole("button", { name: "Discard this note" })).toBeNull();
    paste(box, "Changed: ");
    const discard = within(noteScreen()).getByRole("button", { name: "Discard changes" });
    expect(discard.className).toContain("text-cal-error-ink");
    fireEvent.click(discard);
    expect(confirm).toHaveBeenLastCalledWith("Discard your changes?");
    expect(noteScreen()).toBeInTheDocument();
    expect(localStorage.getItem(EDIT_KEY)).toContain("Changed");
    confirm.mockReturnValue(true);
    fireEvent.click(within(noteScreen()).getByRole("button", { name: "Discard changes" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem(EDIT_KEY)).toBeNull();
    expect(within(cards()[0]).getByText("Text of mine")).toBeInTheDocument();
    expect(h.save).not.toHaveBeenCalled();
    expect(h.deleteNote).not.toHaveBeenCalled();
  });

  it("goes back to the note, unchanged, on Close", () => {
    show({ initial: [MINE] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
    expect(within(cards()[0]).getByText("Text of mine")).toBeInTheDocument();
    expect(h.save).not.toHaveBeenCalled();
  });

  it("deletes a note after confirming, and reloads the list", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    listReplies.push({ notes: [NEWER], canWrite: true });
    show({ initial: [MINE, NEWER] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(h.deleteNote).toHaveBeenCalledWith("mine"));
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(screen.queryByText("Text of mine")).toBeNull();
    expect(listCalls()).toHaveLength(1);
  });

  it("keeps the note when deletion isn't confirmed", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    show({ initial: [MINE] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Delete" }));
    expect(h.deleteNote).not.toHaveBeenCalled();
  });

  it("shows why a note couldn't be deleted", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteNote.mockResolvedValue({ ok: false, error: "Only the author can change this note." });
    show({ initial: [MINE] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Only the author can change this note.")).toBeInTheDocument();
    expect(cards()).toHaveLength(1);
  });

  it("says there's no signal when deleting can't reach the server, and keeps the note", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteNote.mockRejectedValue(new TypeError("Failed to fetch"));
    show({ initial: [MINE] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("No signal? That didn't go through. Try again.")).toBeInTheDocument();
    expect(within(cards()[0]).getByText("Text of mine")).toBeInTheDocument();
  });

  it("keeps the current list when reloading it fails", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    listReplies.push(500);
    show({ initial: [MINE, NEWER] });
    fireEvent.click(within(cards()[0]).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    // The deleted note is gone; the other stays although the reload failed.
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(within(cards()[0]).getByText("Bob")).toBeInTheDocument();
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

  it("offers the crop estimate box on each note to staff only", () => {
    const view = show({ initial: [NEWER, STAFF_SEES], crop: STAFF_VISIT });
    expect(cards().map((c) => within(c).queryByRole("button", { name: "Add crop estimate" }) !== null)).toEqual([true, true]);
    view.unmount();
    show({ initial: [NEWER, STAFF_SEES] });
    expect(screen.queryByRole("button", { name: "Add crop estimate" })).toBeNull();
    expect(screen.queryByRole("region", { name: /Crop estimate/ })).toBeNull();
  });

  it("opens the box on a note written from the Crop and harvest report template", async () => {
    const saved = note("n-new", { template: "crop-report", mine: true, canEdit: true, canDelete: true, createdAt: "2026-12-14T13:00:00Z" });
    listReplies.push({ notes: [saved], canWrite: true });
    show({ crop: STAFF_VISIT });
    await openComposer();
    fireEvent.change(screen.getByRole("combobox", { name: "Start from a template" }), { target: { value: "crop-report" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.save.mock.calls[0]?.[1]).toMatchObject({ template: "crop-report" }));
    const [card] = await waitFor(() => cards());
    expect(within(card).getByRole("region", { name: "Crop estimate from Cooxupé Santos" })).toBeInTheDocument();
    expect(within(card).getByLabelText("Arabica")).toBeInTheDocument();
    expect(within(card).getByRole("group", { name: "Crop" })).toHaveTextContent("26/2727/28");
  });

  it("reloads the list once an estimate is added", async () => {
    const report = note("rep", { template: "crop-report" });
    listReplies.push({ notes: [{ ...report, cropEstimate: { crop: "26/27", arabica: 4.2, conilon: null, addedAt: "2026-12-14T17:00:00Z" } }], canWrite: true });
    show({ initial: [report], crop: STAFF_VISIT });
    fireEvent.click(screen.getByRole("button", { name: "26/27" }));
    fireEvent.change(screen.getByLabelText("Arabica"), { target: { value: "4.2" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to crop estimates" }));
    expect(await screen.findByText("Added to crop estimates · 14 Dec 2026")).toBeInTheDocument();
    expect(h.addCrop).toHaveBeenCalledWith("rep", { crop: "26/27", arabica: 4.2, conilon: null });
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    await waitFor(() => expect(screen.getByText("26/27 · Arabica 4.2 · Conilon — · Total 4.2 million bags")).toBeInTheDocument());
  });
});
