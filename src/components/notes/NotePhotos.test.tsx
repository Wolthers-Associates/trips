import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { NotePhoto } from "@/lib/notes/types";

const h = vi.hoisted(() => ({
  uploads: vi.fn(),
  deletePhoto: vi.fn(),
  setTranscript: vi.fn(),
  resize: vi.fn(),
  upload: vi.fn(),
}));
vi.mock("@/app/trips/[key]/note-actions", () => ({
  photoUploadsAction: h.uploads,
  deletePhotoAction: h.deletePhoto,
  setTranscriptAction: h.setTranscript,
}));
vi.mock("@/lib/notes/resize", () => ({ resizeToJpeg: h.resize }));
vi.mock("@/lib/notes/upload", () => ({ uploadNotePhoto: h.upload }));

import NotePhotos from "./NotePhotos";

const photo = (id: string, extra: Partial<NotePhoto> = {}): NotePhoto => ({
  id,
  url: `https://storage.test/sign/n1/${id}.jpg`,
  width: 2000,
  height: 1500,
  transcript: null,
  status: "done",
  ...extra,
});

const NO_SIGNAL = "No signal? The photo didn't upload. Your text is still here — try again.";
const NOT_A_PHOTO = "That file isn't a photo this browser can open.";
const LIMIT = "Up to 10 photos per note.";

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

const readReply = (status: string, transcript: string | null = null) => ({ ok: true, json: async () => ({ status, transcript }) });
let fetchMock: ReturnType<typeof vi.fn>;

const file = (name: string, type = "image/jpeg") => new File(["x"], name, { type });
const fileInput = () => document.querySelector("input[type='file']") as HTMLInputElement;
function choose(files: File[]) {
  fireEvent.change(fileInput(), { target: { files } });
}

type Props = Parameters<typeof NotePhotos>[0];
function setup(props: Partial<Props> = {}) {
  const onChanged = vi.fn();
  const element = (more: Partial<Props> = {}) => (
    <NotePhotos noteId="n1" photos={[]} canEdit={false} canRetry={false} surface="calendar" onChanged={onChanged} {...props} {...more} />
  );
  const view = render(element());
  return { onChanged, rerender: (more: Partial<Props> = {}) => view.rerender(element(more)), unmount: view.unmount };
}

beforeEach(() => {
  for (const fn of Object.values(h)) fn.mockReset();
  fetchMock = vi.fn(async () => readReply("done", "typed"));
  vi.stubGlobal("fetch", fetchMock);
  h.resize.mockImplementation(async (f: File) => ({ blob: new Blob([f.name]), width: 1200, height: 900 }));
  let n = 0;
  h.uploads.mockImplementation(async () => {
    n += 1;
    return { ok: true, value: [{ photoId: `new${n}`, path: `n1/new${n}.jpg`, token: `tok${n}` }] };
  });
  h.upload.mockResolvedValue(undefined);
  h.deletePhoto.mockResolvedValue({ ok: true });
  h.setTranscript.mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("NotePhotos: reading status", () => {
  it("shows Reading… for a pending photo", () => {
    setup({ photos: [photo("p1", { status: "pending" })] });
    expect(screen.getByText("Reading…")).toBeInTheDocument();
  });

  it("shows a failed read with Try again, which POSTs the read again and shows the text", async () => {
    const reply = deferred<ReturnType<typeof readReply>>();
    fetchMock.mockReturnValueOnce(reply.promise);
    const { onChanged } = setup({ photos: [photo("p1", { status: "failed" })], canRetry: true });
    expect(screen.getByText("Couldn't read this photo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/visit-notes/photos/p1/read", { method: "POST" });
    expect(await screen.findByText("Reading…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await act(async () => reply.resolve(readReply("done", "Arábica 52 mil sacas")));
    expect(await screen.findByText("Arábica 52 mil sacas")).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalled();
  });

  it("shows Couldn't read this photo again when the retry itself has no signal", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    setup({ photos: [photo("p1", { status: "failed" })], canRetry: true });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument());
    expect(screen.getByText("Couldn't read this photo")).toBeInTheDocument();
  });

  it("offers no Try again to someone who may not read the photo again", () => {
    setup({ photos: [photo("p1", { status: "failed" })], canRetry: false });
    expect(screen.getByText("Couldn't read this photo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("says when a photo has no text", () => {
    setup({ photos: [photo("p1", { status: "empty" })] });
    expect(screen.getByText("No text in this photo")).toBeInTheDocument();
  });
});

describe("NotePhotos: transcripts", () => {
  it("shows a done transcript as plain text to a reader", () => {
    setup({ photos: [photo("p1", { transcript: "Safra 26/27\n52 mil" })] });
    expect(screen.getByText(/Safra 26\/27/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("lets the author edit a done transcript and saves it with setTranscriptAction", async () => {
    const { onChanged } = setup({ photos: [photo("p1", { transcript: "Safra 26/27" })], canEdit: true, canRetry: true });
    const text = screen.getByRole("textbox", { name: "Text of photo 1" });
    expect(text).toHaveValue("Safra 26/27");
    expect(screen.queryByRole("button", { name: "Save text" })).toBeNull();
    fireEvent.change(text, { target: { value: "Safra 26/27 — 52 mil sacas" } });
    fireEvent.click(screen.getByRole("button", { name: "Save text" }));
    await waitFor(() => expect(h.setTranscript).toHaveBeenCalledWith("p1", "Safra 26/27 — 52 mil sacas"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Save text" })).toBeNull();
  });

  it("shows the error when a transcript can't be saved, and keeps the typed text", async () => {
    h.setTranscript.mockResolvedValue({ ok: false, error: "Only the author can change this note." });
    setup({ photos: [photo("p1", { transcript: "a" })], canEdit: true });
    fireEvent.change(screen.getByRole("textbox", { name: "Text of photo 1" }), { target: { value: "ab" } });
    fireEvent.click(screen.getByRole("button", { name: "Save text" }));
    expect(await screen.findByText("Only the author can change this note.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Text of photo 1" })).toHaveValue("ab");
  });
});

describe("NotePhotos: viewing and removing", () => {
  it("opens a larger view from a thumbnail; Escape and Close shut it", () => {
    setup({ photos: [photo("p1"), photo("p2")] });
    fireEvent.click(screen.getByRole("button", { name: "Open photo 2" }));
    const viewer = screen.getByRole("dialog", { name: "Photo 2" });
    expect(within(viewer).getByRole("img")).toHaveAttribute("src", "https://storage.test/sign/n1/p2.jpg");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open photo 1" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Photo 1" })).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("puts the larger view on the page body, so no popover or card can clip it", () => {
    setup({ photos: [photo("p1")] });
    fireEvent.click(screen.getByRole("button", { name: "Open photo 1" }));
    expect(screen.getByRole("dialog", { name: "Photo 1" }).parentElement).toBe(document.body);
  });

  it("gives focus to Close on opening, and back to the thumbnail on closing", () => {
    setup({ photos: [photo("p1"), photo("p2")] });
    const thumb = screen.getByRole("button", { name: "Open photo 2" });
    fireEvent.click(thumb);
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(thumb).toHaveFocus();
    fireEvent.click(thumb);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(thumb).toHaveFocus();
  });

  it("doesn't take focus again when the photos reload while it is open", () => {
    const { rerender } = setup({ photos: [photo("p1")] });
    fireEvent.click(screen.getByRole("button", { name: "Open photo 1" }));
    const close = screen.getByRole("button", { name: "Close" });
    expect(close).toHaveFocus();
    close.blur();
    rerender({ photos: [photo("p1", { transcript: "new" })], onChanged: vi.fn() });
    expect(screen.getByRole("dialog", { name: "Photo 1" })).toBeInTheDocument();
    expect(close).not.toHaveFocus();
  });

  it("lets the author remove a photo after confirming", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { onChanged } = setup({ photos: [photo("p1"), photo("p2")], canEdit: true });
    fireEvent.click(screen.getByRole("button", { name: "Remove photo 2" }));
    expect(confirm).toHaveBeenCalled();
    await waitFor(() => expect(h.deletePhoto).toHaveBeenCalledWith("p2"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Open photo 2" })).toBeNull());
    expect(onChanged).toHaveBeenCalled();
  });

  it("keeps the photo when removal is not confirmed", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    setup({ photos: [photo("p1")], canEdit: true });
    fireEvent.click(screen.getByRole("button", { name: "Remove photo 1" }));
    expect(h.deletePhoto).not.toHaveBeenCalled();
  });

  it("offers no Add photos or Remove to a reader", () => {
    setup({ photos: [photo("p1")] });
    expect(screen.queryByRole("button", { name: "Add photos" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Remove photo/ })).toBeNull();
  });
});

describe("NotePhotos: adding photos", () => {
  it("takes several images from the camera or library", () => {
    setup({ canEdit: true });
    expect(fileInput()).toHaveAttribute("accept", "image/*");
    expect(fileInput()).toHaveAttribute("multiple");
    const add = screen.getByRole("button", { name: "Add photos" });
    expect(add).toBeEnabled();
    expect(add.className).toContain("[@media(hover:none)]:min-h-11");
  });

  it("disables Add photos at 10 photos and says why", () => {
    setup({ canEdit: true, photos: Array.from({ length: 10 }, (_, i) => photo(`p${i}`)) });
    expect(screen.getByRole("button", { name: "Add photos" })).toBeDisabled();
    expect(screen.getByText(LIMIT)).toBeInTheDocument();
  });

  it("resizes, asks for an upload slot, uploads and reads each photo in turn", async () => {
    const { onChanged } = setup({ canEdit: true });
    choose([file("a.jpg"), file("b.heic", "image/heic")]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(h.resize.mock.calls.map((c) => (c[0] as File).name)).toEqual(["a.jpg", "b.heic"]);
    expect(h.uploads).toHaveBeenNthCalledWith(1, "n1", [{ width: 1200, height: 900 }]);
    expect(h.upload).toHaveBeenNthCalledWith(1, "n1/new1.jpg", "tok1", expect.any(Blob));
    expect(h.upload).toHaveBeenNthCalledWith(2, "n1/new2.jpg", "tok2", expect.any(Blob));
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/visit-notes/photos/new1/read", { method: "POST" });
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/visit-notes/photos/new2/read", { method: "POST" });
    // The author's transcripts come back editable.
    await waitFor(() => expect(screen.getAllByDisplayValue("typed")).toHaveLength(2));
    expect(onChanged).toHaveBeenCalled();
  });

  it("shows Reading… for a new photo while Claude reads it", async () => {
    const reply = deferred<ReturnType<typeof readReply>>();
    fetchMock.mockReturnValueOnce(reply.promise);
    setup({ canEdit: true });
    choose([file("a.jpg")]);
    expect(await screen.findByText("Reading…")).toBeInTheDocument();
    await act(async () => reply.resolve(readReply("empty")));
    expect(await screen.findByText("No text in this photo")).toBeInTheDocument();
  });

  it("saves an unsaved note first, once, then adds the photos to it", async () => {
    const ensureNoteId = vi.fn(async () => "fresh");
    setup({ noteId: null, canEdit: true, ensureNoteId });
    choose([file("a.jpg"), file("b.jpg")]);
    await waitFor(() => expect(h.upload).toHaveBeenCalledTimes(2));
    expect(ensureNoteId).toHaveBeenCalledTimes(1);
    expect(h.uploads.mock.calls.map((c) => c[0])).toEqual(["fresh", "fresh"]);
  });

  it("adds nothing when the note can't be saved first", async () => {
    const ensureNoteId = vi.fn(async () => null);
    setup({ noteId: null, canEdit: true, ensureNoteId });
    choose([file("a.jpg")]);
    await waitFor(() => expect(ensureNoteId).toHaveBeenCalled());
    expect(h.resize).not.toHaveBeenCalled();
    expect(h.uploads).not.toHaveBeenCalled();
  });

  it("refuses a file the browser can't open as a photo, and goes on with the rest", async () => {
    h.resize.mockImplementation(async (f: File) => {
      if (f.name === "notes.pdf") throw new Error("NOT_A_PHOTO");
      return { blob: new Blob(["x"]), width: 10, height: 10 };
    });
    setup({ canEdit: true });
    choose([file("notes.pdf", "application/pdf"), file("b.jpg")]);
    expect(await screen.findByText(NOT_A_PHOTO)).toBeInTheDocument();
    await waitFor(() => expect(h.upload).toHaveBeenCalledTimes(1));
    expect(h.uploads).toHaveBeenCalledTimes(1);
  });

  it("removes the photo's row when its upload fails, says so, and stops", async () => {
    h.upload.mockRejectedValueOnce(new Error("Failed to fetch"));
    const { onChanged } = setup({ canEdit: true });
    choose([file("a.jpg"), file("b.jpg")]);
    expect(await screen.findByText(NO_SIGNAL)).toBeInTheDocument();
    expect(h.deletePhoto).toHaveBeenCalledWith("new1");
    expect(h.uploads).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalled();
  });

  it("shows the server's message when no upload slot is given", async () => {
    h.uploads.mockResolvedValueOnce({ ok: false, error: "Up to 10 photos per note." });
    setup({ canEdit: true });
    choose([file("a.jpg")]);
    expect(await screen.findByText(LIMIT)).toBeInTheDocument();
    expect(h.upload).not.toHaveBeenCalled();
  });

  it("says when a batch starts and when it ends", async () => {
    const upload = deferred<void>();
    h.upload.mockReturnValueOnce(upload.promise);
    const onBusyChange = vi.fn();
    setup({ canEdit: true, onBusyChange });
    choose([file("a.jpg")]);
    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    expect(onBusyChange.mock.calls).toEqual([[true]]);
    await act(async () => upload.resolve());
    await waitFor(() => expect(onBusyChange.mock.calls).toEqual([[true], [false]]));
  });

  it("stops after the photo in flight when it is closed, and leaves no preview link behind", async () => {
    // jsdom has no object URLs: lend it a pair for this test only.
    const saved = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
    const create = vi.fn(() => `blob:preview-${create.mock.calls.length}`);
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    try {
      const second = deferred<void>();
      h.upload.mockResolvedValueOnce(undefined).mockReturnValueOnce(second.promise);
      const { unmount } = setup({ canEdit: true });
      choose([file("a.jpg"), file("b.jpg"), file("c.jpg")]);
      await waitFor(() => expect(h.upload).toHaveBeenCalledTimes(2));
      expect(create).toHaveBeenCalledTimes(1);
      unmount();
      expect(revoke.mock.calls).toEqual([["blob:preview-1"]]);
      // The upload in flight finishes, so its file and row match; nothing after it starts.
      await act(async () => second.resolve());
      await act(async () => {});
      expect(h.resize).toHaveBeenCalledTimes(2);
      expect(h.uploads).toHaveBeenCalledTimes(2);
      expect(create).toHaveBeenCalledTimes(1);
      expect(h.deletePhoto).not.toHaveBeenCalled();
    } finally {
      Object.assign(URL, saved);
    }
  });

  it("adds only as many as fit under 10, and says so", async () => {
    setup({ canEdit: true, photos: Array.from({ length: 9 }, (_, i) => photo(`p${i}`)) });
    choose([file("a.jpg"), file("b.jpg"), file("c.jpg")]);
    await waitFor(() => expect(h.upload).toHaveBeenCalledTimes(1));
    expect(screen.getByText(LIMIT)).toBeInTheDocument();
    expect(h.resize).toHaveBeenCalledTimes(1);
  });
});
