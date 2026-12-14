// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { NoteDoc, VisitNote } from "@/lib/notes/types";

const h = vi.hoisted(() => ({ deleteNote: vi.fn(), addCrop: vi.fn() }));
vi.mock("@/app/trips/[key]/note-actions", () => ({
  deleteVisitNoteAction: h.deleteNote,
  addCropEstimateAction: h.addCrop,
  deletePhotoAction: vi.fn(),
  photoUploadsAction: vi.fn(),
  setTranscriptAction: vi.fn(),
}));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: vi.fn(), deleteRecordingTakeAction: vi.fn() }));
vi.mock("@/lib/notes/recording-queue", async () => (await import("./recording-queue.fake")).queueModule);

import { q } from "./recording-queue.fake";
import NoteReader from "./NoteReader";

const OWNER = "a1b2c3d4e5f60718";
const VISIT = { title: "Cooxupé", when: "Tue 6 Jul · 14:00–16:30" };
const CROP = { visitDay: "2026-12-14", companyName: "Cooxupé Santos" };
const doc = (text: string): NoteDoc => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

const note = (extra: Partial<VisitNote> = {}): VisitNote => ({
  id: "n1",
  kind: "visit",
  meeting: null,
  planItemId: "i1",
  companyId: "c1",
  content: doc("Harvest ends in July"),
  text: "Harvest ends in July",
  template: null,
  shareWithHost: false,
  authorName: "Ann Guest",
  mine: false,
  canEdit: false,
  canDelete: false,
  createdAt: "2026-12-14T13:00:00Z",
  updatedAt: "2026-12-14T13:00:00Z",
  photos: [],
  recordings: [],
  cropEstimate: null,
  ...extra,
});

type Props = Parameters<typeof NoteReader>[0];
let spies: { onEdit: Mock<() => void>; onClose: Mock<() => void>; onChanged: Mock<() => void>; onDeleted: Mock<(id: string) => void> };
function read(props: Partial<Props> = {}) {
  return render(<NoteReader note={note()} visit={VISIT} surface="calendar" timeZone="America/Sao_Paulo" draftOwner={OWNER} {...spies} {...props} />);
}
const screenEl = () => screen.getByRole("dialog", { name: "Note on Cooxupé" });
const more = () => fireEvent.click(within(screenEl()).getByRole("button", { name: "More" }));

beforeEach(() => {
  spies = { onEdit: vi.fn(), onClose: vi.fn(), onChanged: vi.fn(), onDeleted: vi.fn() };
  h.deleteNote.mockReset().mockResolvedValue({ ok: true });
  h.addCrop.mockReset().mockResolvedValue({ ok: true, value: { addedAt: "2026-12-14T17:00:00Z" } });
  q.reset();
  // The visit (14 Dec) is today unless a test says otherwise.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("NoteReader", () => {
  it("a row opens the reader with the note's text, photos and recordings", () => {
    const photo = { id: "p1", url: "https://s/p1.jpg", thumbUrl: null, width: 1, height: 1, transcript: null, status: "pending" as const };
    const recording = { id: "r1", takeId: "t1", part: 1, url: "https://s/r1.m4a", mimeType: "audio/mp4", durationMs: 300_000, recordedAt: "2026-12-14T13:02:00Z", transcript: null, status: "done" as const };
    read({ note: note({ photos: [photo], recordings: [recording] }) });
    const dialog = screenEl();
    expect(within(dialog).getByText("Harvest ends in July")).toBeInTheDocument();
    expect(within(dialog).getByText("Reading…")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Recording")).toHaveAttribute("src", "https://s/r1.m4a");
    // Top bar: the company, who wrote it, the visit's time.
    expect(within(dialog).getByText("Cooxupé")).toBeInTheDocument();
    expect(within(dialog).getByText("by Ann Guest")).toBeInTheDocument();
    expect(within(dialog).getByText(VISIT.when)).toBeInTheDocument();
    expect(within(dialog).queryByRole("textbox", { name: "Note" })).toBeNull();
  });

  it("Edit shows only for a note the reader may edit, and opens the writer", () => {
    const view = read();
    expect(within(screenEl()).queryByRole("button", { name: "Edit" })).toBeNull();
    view.unmount();
    read({ note: note({ mine: true, canEdit: true }) });
    fireEvent.click(within(screenEl()).getByRole("button", { name: "Edit" }));
    expect(spies.onEdit).toHaveBeenCalledTimes(1);
    expect(spies.onClose).not.toHaveBeenCalled();
  });

  it("Delete shows only when canDelete; it asks, drops this device's waiting parts first, deletes, and closes", async () => {
    const view = read();
    // Nothing to offer: no More at all.
    expect(within(screenEl()).queryByRole("button", { name: "More" })).toBeNull();
    view.unmount();

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    read({ note: note({ canDelete: true }), recordingsHere: true });
    more();
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    // Not confirmed: nothing goes. The question names the recordings waiting here too.
    expect(confirm).toHaveBeenLastCalledWith("Delete this note and its recordings?");
    expect(h.deleteNote).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    more();
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    await waitFor(() => expect(spies.onDeleted).toHaveBeenCalledWith("n1"));
    expect(h.deleteNote).toHaveBeenCalledWith("n1");
    expect(q.dropNoteParts).toHaveBeenCalledWith(OWNER, "n1");
    expect(q.dropNoteParts.mock.invocationCallOrder[0]).toBeLessThan(q.flushSettled.mock.invocationCallOrder[0]);
    expect(q.flushSettled.mock.invocationCallOrder.at(-1)!).toBeLessThan(h.deleteNote.mock.invocationCallOrder[0]);
  });

  it("a delete that fails keeps the reader open with the reason", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteNote.mockResolvedValue({ ok: false, error: "You can't delete this note." });
    read({ note: note({ canDelete: true }) });
    more();
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    expect(await within(screenEl()).findByRole("alert")).toHaveTextContent("You can't delete this note.");
    expect(spies.onDeleted).not.toHaveBeenCalled();
    expect(within(screenEl()).getByText("Harvest ends in July")).toBeInTheDocument();
  });

  it("staff see Crop estimate in More on someone else's note, and it opens the box", () => {
    read({ crop: CROP });
    expect(within(screenEl()).queryByRole("region", { name: /Crop estimate/ })).toBeNull();
    more();
    fireEvent.click(screen.getByRole("menuitem", { name: "Crop estimate" }));
    const panel = within(screenEl()).getByRole("region", { name: "Crop estimate from Cooxupé Santos" });
    expect(within(panel).getByLabelText("Arabica")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Add to crop estimates" })).toBeInTheDocument();
  });

  it("a client never sees Crop estimate or the \"Added to crop estimates\" line", () => {
    const sent = { crop: "26/27", arabica: 4.2, conilon: null, addedAt: "2026-12-14T17:00:00Z" };
    read({ note: note({ canDelete: true, cropEstimate: sent }) });
    more();
    expect(screen.queryByRole("menuitem", { name: "Crop estimate" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Delete this note" })).toBeInTheDocument();
    expect(screen.queryByText(/Added to crop estimates/)).toBeNull();
  });

  it("a note that sent an estimate shows the line to staff", () => {
    const sent = { crop: "26/27", arabica: 4.2, conilon: null, addedAt: "2026-12-14T17:00:00Z" };
    read({ crop: CROP, note: note({ cropEstimate: sent }) });
    expect(within(screenEl()).getByText("Added to crop estimates · 14 Dec 2026")).toBeInTheDocument();
  });

  it("Escape closes the reader and focus returns to its row", () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Row
          </button>
          {open && <NoteReader note={note()} visit={VISIT} surface="calendar" timeZone="America/Sao_Paulo" draftOwner={OWNER} {...spies} onClose={() => setOpen(false)} />}
        </>
      );
    }
    render(<Host />);
    const rowButton = screen.getByRole("button", { name: "Row" });
    rowButton.focus();
    fireEvent.click(rowButton);
    expect(screenEl()).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(rowButton).toHaveFocus();
  });
});

describe("NoteReader: sections", () => {
  const h2 = (t: string): NoteDoc => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: t }] });
  const para = (t: string): NoteDoc => ({ type: "paragraph", content: [{ type: "text", text: t }] });
  const sectioned = () => note({ content: { type: "doc", content: [h2("Quality"), para("Screen 17"), h2("Next steps"), para("Send samples")] }, text: "Quality Screen 17 Next steps Send samples" });
  function viewport(width: number) {
    vi.stubGlobal("matchMedia", (query: string) => {
      const min = /min-width:\s*(\d+)px/.exec(query);
      return { matches: min ? width >= Number(min[1]) : false, media: query, addEventListener: () => {}, removeEventListener: () => {} };
    });
  }
  afterEach(() => vi.unstubAllGlobals());

  it("shows the sections as chips below 900 px and as a list from 900 px, with no handles, menus or Add section", async () => {
    viewport(390);
    const view = read({ note: sectioned() });
    const strip = screenEl().querySelector("[data-note-strip]") as HTMLElement;
    expect(within(strip).getByRole("button", { name: "Next steps" })).toBeInTheDocument();
    expect(within(screenEl()).queryByRole("button", { name: "Add section" })).toBeNull();
    expect(within(screenEl()).queryByRole("button", { name: /^Options for/ })).toBeNull();
    view.unmount();
    viewport(1024);
    read({ note: sectioned() });
    const side = screenEl().querySelector("[data-note-side]") as HTMLElement;
    expect(within(side).getByRole("heading", { name: "Sections" })).toBeInTheDocument();
    expect(within(side).queryByRole("button", { name: /^Drag / })).toBeNull();
    expect(within(side).queryByRole("button", { name: "Section options" })).toBeNull();
    expect(within(screenEl()).queryByRole("button", { name: "Add section" })).toBeNull();
    expect(screenEl().querySelector("[data-note-strip]")).toBeNull();
  });

  it("a section jumps the read-only note to its heading and is marked", async () => {
    viewport(1024);
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    read({ note: sectioned() });
    await screen.findByRole("heading", { level: 2, name: "Next steps" });
    const side = screenEl().querySelector("[data-note-side]") as HTMLElement;
    fireEvent.click(within(side).getByRole("button", { name: "Next steps" }));
    expect(scroll.mock.instances.at(-1)).toBe(screen.getByRole("heading", { level: 2, name: "Next steps" }));
    expect(within(side).getByRole("button", { name: "Next steps" })).toHaveAttribute("aria-current", "true");
  });

  it("a note with no headings has no list and no chips", () => {
    viewport(390);
    read();
    expect(screenEl().querySelector("[data-note-strip]")).toBeNull();
    expect(screenEl().querySelector("[data-note-side]")).toBeNull();
  });
});
