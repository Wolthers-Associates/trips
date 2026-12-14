import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { storedNotes } from "@/lib/notes/note-store";
import type { VisitNote } from "@/lib/notes/types";
import { item } from "@/test/trip-fixture";

const h = vi.hoisted(() => ({ setStatus: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: vi.fn(), createSiteAction: vi.fn() }));
vi.mock("@/app/trips/[key]/actions", () => ({
  setVisitStatusAction: h.setStatus,
  setVisitHostAction: vi.fn(),
  setVisitLocationAction: vi.fn(),
}));
vi.mock("./SupplierCard", () => ({ default: () => null }));
vi.mock("./HostPicker", () => ({ default: () => null }));
vi.mock("@/app/trips/[key]/note-actions", () => ({
  saveVisitNoteAction: vi.fn(),
  deleteVisitNoteAction: vi.fn(),
  photoUploadsAction: vi.fn(),
  deletePhotoAction: vi.fn(),
  setTranscriptAction: vi.fn(),
  addCropEstimateAction: vi.fn(),
}));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: vi.fn(), deleteRecordingTakeAction: vi.fn() }));
vi.mock("@/lib/notes/resize", () => ({ resizeToJpeg: vi.fn() }));
vi.mock("@/lib/notes/upload", () => ({ uploadNotePhoto: vi.fn() }));

import VisitPopover from "./VisitPopover";

const note = (id: string, text: string): VisitNote => ({
  id,
  kind: "visit",
  meeting: null,
  planItemId: "v1",
  companyId: "c1",
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
  text,
  template: null,
  shareWithHost: false,
  authorName: "Daniel",
  mine: true,
  canEdit: true,
  canDelete: true,
  createdAt: "2027-07-07T13:05:00Z",
  updatedAt: "2027-07-07T13:05:00Z",
  photos: [],
  recordings: [],
  cropEstimate: null,
});

const companyVisit = item({ id: "v1", kind: "visit", title: "Cooxupé", companyId: "c1", status: "proposed" });
const freeTextVisit = item({ id: "v2", kind: "visit", title: "Lunch with the mayor", companyId: null, status: "proposed" });

/** What GET /api/visit-notes answers, by item id; an Error means no signal. */
let replies: Record<string, unknown>;
let fetchMock: ReturnType<typeof vi.fn>;
const notesCalls = () => fetchMock.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith("/api/visit-notes"));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  h.setStatus.mockReset().mockResolvedValue({ ok: true });
  h.refresh.mockReset();
  replies = {};
  fetchMock = vi.fn(async (url: string) => {
    if (url.startsWith("/api/visit-notes?")) {
      const reply = replies[new URL(url, "http://x").searchParams.get("itemId") ?? ""];
      if (reply instanceof Error) throw reply;
      if (reply === 500) return { ok: false, status: 500, json: async () => ({ error: "Could not load notes" }) };
      return { ok: true, status: 200, json: async () => reply ?? { notes: [], canWrite: true } };
    }
    return { ok: true, status: 200, json: async () => ({ locations: [] }) };
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const show = (visit = companyVisit, timeZone?: string) =>
  render(<VisitPopover item={visit} tripKey="JOH-JUL27" timeZone={timeZone} onClose={() => {}} />);

describe("VisitPopover notes", () => {
  it("shows the Notes section for a company visit, with its notes, after a quiet loading line", async () => {
    replies.v1 = { notes: [note("n1", "Bought 300 bags")], canWrite: true };
    show();
    expect(screen.getByText("Loading notes…")).toBeInTheDocument();
    const section = await screen.findByRole("region", { name: "Notes" });
    expect(notesCalls()).toEqual(["/api/visit-notes?itemId=v1"]);
    expect(within(section).getByText("Bought 300 bags")).toBeInTheDocument();
    expect(within(section).getByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(screen.queryByText("Loading notes…")).toBeNull();
  });

  it("offers to send a note's crop estimate to sys (the calendar is staff-only), with the visit's crops", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
    try {
      replies.v1 = { notes: [note("n1", "Bought 300 bags")], canWrite: true };
      render(<VisitPopover item={{ ...companyVisit, day: "2026-12-14" }} tripKey="RIC-DEC26" onClose={() => {}} />);
      // The note is opened to read, and the box is in a panel from More.
      fireEvent.click(await screen.findByRole("button", { name: /^Note by Daniel/ }));
      fireEvent.click(await screen.findByRole("button", { name: "More" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Crop estimate" }));
      expect(screen.getByRole("region", { name: "Crop estimate from Cooxupé" })).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Crop" })).toHaveTextContent("26/2727/28");
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers no way to add a note when the server says the viewer can't write", async () => {
    replies.v1 = { notes: [], canWrite: false };
    show();
    await screen.findByRole("region", { name: "Notes" });
    expect(screen.queryByRole("button", { name: "Add a note" })).toBeNull();
  });

  it("has no Notes section, and asks for none, on a free-text visit", async () => {
    show(freeTextVisit);
    await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument());
    expect(screen.queryByText("Notes")).toBeNull();
    expect(screen.queryByText("Loading notes…")).toBeNull();
    expect(notesCalls()).toEqual([]);
  });

  it.each([
    ["no signal", new TypeError("Failed to fetch")],
    ["a server error", 500],
  ])("says quietly when the notes can't load (%s), and the rest still works", async (_, reply) => {
    replies.v1 = reply;
    show();
    expect(await screen.findByText("Couldn't load notes.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Notes" })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Confirmed" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(h.setStatus).toHaveBeenCalledWith("v1", "confirmed", ""));
  });

  it("tries loading the notes again from Couldn't load notes.", async () => {
    replies.v1 = new TypeError("Failed to fetch");
    show();
    expect(await screen.findByText("Couldn't load notes.")).toBeInTheDocument();
    replies.v1 = { notes: [note("n1", "Bought 300 bags")], canWrite: true };
    const retry = screen.getByRole("button", { name: "Try again" });
    expect(retry.className).toContain("[@media(hover:none)]:min-h-11");
    fireEvent.click(retry);
    expect(screen.getByText("Loading notes…")).toBeInTheDocument();
    const section = await screen.findByRole("region", { name: "Notes" });
    expect(within(section).getByText("Bought 300 bags")).toBeInTheDocument();
    expect(notesCalls()).toEqual(["/api/visit-notes?itemId=v1", "/api/visit-notes?itemId=v1"]);
    expect(screen.queryByText("Couldn't load notes.")).toBeNull();
  });

  it("says again when trying again fails too", async () => {
    replies.v1 = 500;
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(notesCalls()).toHaveLength(2));
    expect(await screen.findByText("Couldn't load notes.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("calls its own Save button Save changes, and the note writer has no Save to be taken for it", async () => {
    show();
    await screen.findByRole("region", { name: "Notes" });
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add a note" }));
    // The writer saves itself: it has Done, and no Save, so the popover's own is the only one that saves.
    expect(await screen.findByRole("button", { name: "Done" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("keeps a note being typed under the owner the server gave, so a closed popover doesn't lose it", async () => {
    localStorage.clear();
    replies.v1 = { notes: [], canWrite: true, draftOwner: "0123456789abcdef" };
    const first = show();
    fireEvent.click(await screen.findByRole("button", { name: "Add a note" }));
    const box = await screen.findByRole("textbox", { name: "Note" });
    const event = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
    event.clipboardData = { getData: (t: string) => (t === "text/plain" ? "Halfway" : ""), types: ["text/plain"], files: [] };
    box.dispatchEvent(event);
    // Kept on this device under the owner the server gave, the moment it is typed.
    await waitFor(async () => expect(JSON.stringify(await storedNotes("0123456789abcdef", { itemId: "v1" }))).toContain("Halfway"));
    first.unmount();
    show();
    expect(await screen.findByRole("button", { name: "Continue your note" })).toBeInTheDocument();
    localStorage.clear();
  });

  it("opens a note on the note screen, named for the visit, with its day and time", async () => {
    show(item({ id: "v1", kind: "visit", title: "Cooxupé", companyId: "c1", status: "proposed", startMin: 840, endMin: 990 }));
    fireEvent.click(await screen.findByRole("button", { name: "Add a note" }));
    const dialog = screen.getByRole("dialog", { name: "Note on Cooxupé" });
    expect(within(dialog).getByText("Tue 6 Jul · 14:00–16:30")).toBeInTheDocument();
    expect(dialog.className).toContain("bg-cal-card");
  });

  it("gives the note screen the visit's day alone when the visit has no time", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Add a note" }));
    expect(within(screen.getByRole("dialog", { name: "Note on Cooxupé" })).getByText("Tue 6 Jul")).toBeInTheDocument();
  });

  it("heads the popover with the visit, and the Notes under it", async () => {
    show();
    await screen.findByRole("region", { name: "Notes" });
    expect(screen.getByRole("heading", { level: 2, name: "Cooxupé" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Notes" })).toBeInTheDocument();
  });

  it("shows note times on the trip's clock", async () => {
    replies.v1 = { notes: [note("n1", "Bought 300 bags")], canWrite: true };
    show(companyVisit, "Europe/Amsterdam");
    expect(await screen.findByText("7 Jul 2027, 15:05")).toBeInTheDocument();
  });

  it("shows the notes of the visit it is showing, after switching to another", async () => {
    const other = item({ id: "v3", kind: "visit", title: "Exporter", companyId: "c3", status: "proposed" });
    replies.v1 = { notes: [note("n1", "Bought 300 bags")], canWrite: true };
    replies.v3 = { notes: [note("n3", "Warehouse full")], canWrite: true };
    const view = show();
    await screen.findByText("Bought 300 bags");
    view.rerender(<VisitPopover item={other} tripKey="JOH-JUL27" onClose={() => {}} />);
    expect(await screen.findByText("Warehouse full")).toBeInTheDocument();
    expect(screen.queryByText("Bought 300 bags")).toBeNull();
  });
});
