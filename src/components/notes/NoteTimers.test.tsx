// @vitest-environment jsdom
// The waits are shortened here (the session's 3 s and the retry's 30 s) so what happens between them can be seen in real time.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { forgetMoves } from "@/lib/notes/note-sync";
import type { NoteDoc, VisitNote } from "@/lib/notes/types";

const h = vi.hoisted(() => ({ save: vi.fn(), deleteNote: vi.fn() }));
vi.mock("@/app/trips/[key]/note-actions", () => ({
  saveVisitNoteAction: h.save,
  deleteVisitNoteAction: h.deleteNote,
  photoUploadsAction: vi.fn(),
  deletePhotoAction: vi.fn(),
  setTranscriptAction: vi.fn(),
  addCropEstimateAction: vi.fn(),
}));
vi.mock("@/lib/notes/resize", () => ({ resizeToJpeg: vi.fn() }));
vi.mock("@/lib/notes/upload", () => ({ uploadNotePhoto: vi.fn() }));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: vi.fn(), deleteRecordingTakeAction: vi.fn() }));
vi.mock("@/lib/notes/recording-queue", async () => (await import("./recording-queue.fake")).queueModule);
vi.mock("@/lib/notes/note-sync", async (original) => ({ ...(await original<typeof import("@/lib/notes/note-sync")>()), SYNC_DELAY_MS: 150 }));
vi.mock("@/lib/notes/use-recording-queue", async (original) => ({ ...(await original<typeof import("@/lib/notes/use-recording-queue")>()), RETRY_MS: 100 }));

import { q } from "./recording-queue.fake";
import NoteWriter from "./NoteWriter";
import VisitNotes from "./VisitNotes";

const OWNER = "a1b2c3d4e5f60718";
const VISIT = { title: "Cooxupé", when: "Tue 6 Jul · 14:00–16:30" };
const SERVER_ID = "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f";
const CHANGED_ELSEWHERE = "This note was changed on another device.";
const stamp = (n: number) => `2027-07-09T10:00:0${n}.000Z`;
const doc = (text: string): NoteDoc => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const serverNote = (extra: Partial<VisitNote> = {}): VisitNote => ({
  id: SERVER_ID, kind: "visit", meeting: null, planItemId: "i1", companyId: "c1", content: doc("Saved text"), text: "Saved text", template: null, shareWithHost: false,
  authorName: "Daniel", mine: true, canEdit: true, canDelete: true, createdAt: "2027-07-09T09:00:00Z", updatedAt: stamp(0),
  photos: [], recordings: [], cropEstimate: null, ...extra,
});
const sleep = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
function paste(target: Element, text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
  event.clipboardData = { getData: (t: string) => (t === "text/plain" ? text : ""), types: ["text/plain"], files: [] };
  act(() => {
    target.dispatchEvent(event);
  });
}

let order: string[];
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  forgetMoves();
  localStorage.clear();
  order = [];
  h.save.mockReset().mockImplementation(async (_i: string, input: { noteId?: string; newId?: string }) => ({ ok: true, value: { noteId: input.noteId ?? input.newId, updatedAt: stamp(1) } }));
  h.deleteNote.mockReset().mockImplementation(async () => {
    order.push("delete");
    return { ok: true };
  });
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ notes: [serverNote()], canWrite: true }) })));
  q.reset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Delete stops the session's sending", () => {
  const spies = () => ({ onClose: vi.fn(), onChanged: vi.fn(), onDeleted: vi.fn(), onLinksExpired: vi.fn() });
  const mount = (owner: string | null, onDeleted = vi.fn()) =>
    render(<NoteWriter itemId="i1" note={serverNote()} visit={VISIT} surface="calendar" draftOwner={owner} timeZone="America/Sao_Paulo" {...spies()} onDeleted={onDeleted} />);
  const remove = () => {
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
  };

  it.each([["with an owner", OWNER], ["with nobody to keep for", null]])("typing just before Delete sends nothing afterwards, not at the end of the wait nor on a retry (%s)", async (_n, owner) => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const onDeleted = vi.fn();
    mount(owner, onDeleted);
    paste(await screen.findByRole("textbox", { name: "Note" }), " more");
    remove();
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    await sleep(450);
    expect(h.save).not.toHaveBeenCalled();
    expect(h.deleteNote).toHaveBeenCalledTimes(1);
  });

  it("a retry of a note waiting for signal doesn't come back after Delete either", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.save.mockRejectedValue(new TypeError("Failed to fetch"));
    const onDeleted = vi.fn();
    mount(OWNER, onDeleted);
    paste(await screen.findByRole("textbox", { name: "Note" }), " more");
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1));
    await screen.findByText(/uploads when there's signal/);
    remove();
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    const calls = h.save.mock.calls.length;
    await sleep(450);
    expect(h.save).toHaveBeenCalledTimes(calls);
  });

  it("a send in flight when Delete is confirmed ends first: the delete is asked after it", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    let landed!: () => void;
    h.save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          landed = () => {
            order.push("save landed");
            resolve({ ok: true, value: { noteId: SERVER_ID, updatedAt: stamp(1) } });
          };
        }),
    );
    const onDeleted = vi.fn();
    mount(OWNER, onDeleted);
    paste(await screen.findByRole("textbox", { name: "Note" }), " more");
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1));
    remove();
    await sleep(80);
    expect(h.deleteNote).not.toHaveBeenCalled();
    landed();
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(SERVER_ID));
    expect(order).toEqual(["save landed", "delete"]);
  });
});

describe("the Notes section leaves the open note to its writer", () => {
  /** A server that takes a save only on the version it last gave out. */
  let server: { stamp: number };
  beforeEach(() => {
    server = { stamp: 0 };
    h.save.mockImplementation(async (_i: string, input: { noteId?: string; baseUpdatedAt?: string }) => {
      if (input.baseUpdatedAt !== stamp(server.stamp)) return { ok: false, error: CHANGED_ELSEWHERE };
      server.stamp += 1;
      return { ok: true, value: { noteId: input.noteId, updatedAt: stamp(server.stamp) } };
    });
  });
  const open = async () => {
    render(<VisitNotes itemId="i1" tripKey="RIC-DEC26" initial={[serverNote()]} canWrite surface="calendar" draftOwner={OWNER} visit={VISIT} />);
    fireEvent.click(screen.getByRole("button", { name: /^Note by Daniel/ }));
    // The row opens the reader; Edit opens the writer.
    fireEvent.click(within(screen.getByRole("dialog", { name: "Note on Cooxupé" })).getByRole("button", { name: "Edit" }));
    return screen.findByRole("textbox", { name: "Note" });
  };
  const dialog = () => screen.getByRole("dialog", { name: "Note on Cooxupé" });

  it("signal coming back while a note is being typed doesn't send it from the section, and the writer's own saves go on the right base", async () => {
    const box = await open();
    paste(box, " a");
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await sleep(60);
    expect(h.save).not.toHaveBeenCalled();
    paste(box, " b");
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1), { timeout: 1000 });
    expect(h.save.mock.calls[0][1]).toMatchObject({ noteId: SERVER_ID, baseUpdatedAt: stamp(0) });
    await within(dialog()).findByText("Saved");
    paste(box, " c");
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2), { timeout: 1000 });
    expect(h.save.mock.calls[1][1]).toMatchObject({ baseUpdatedAt: stamp(1) });
    await within(dialog()).findByText("Saved");
    expect(screen.queryByText(CHANGED_ELSEWHERE)).toBeNull();
  });

  it("a retry coming due while the note is still being typed doesn't send it from the section either", async () => {
    const box = await open();
    // Typing with gaps shorter than the wait: the note stays unsent for longer than a retry.
    for (let i = 0; i < 6; i++) {
      paste(box, ` w${i}`);
      await sleep(45);
    }
    expect(h.save).not.toHaveBeenCalled();
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1), { timeout: 1000 });
    expect(h.save.mock.calls[0][1]).toMatchObject({ baseUpdatedAt: stamp(0) });
    paste(box, " more");
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2), { timeout: 1000 });
    await within(dialog()).findByText("Saved");
    expect(screen.queryByText(CHANGED_ELSEWHERE)).toBeNull();
  });

  it("once the writer is closed, the section sends what is left, as before", async () => {
    h.save.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const box = await open();
    paste(box, " offline");
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1), { timeout: 1000 });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(h.save.mock.calls.length).toBeGreaterThanOrEqual(2), { timeout: 1000 });
    expect(h.save.mock.calls.at(-1)![1]).toMatchObject({ noteId: SERVER_ID, baseUpdatedAt: stamp(0) });
  });
});
