import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { WaitingPart } from "@/lib/notes/recording-queue";
import type { NoteRecording } from "@/lib/notes/types";

const h = vi.hoisted(() => ({ deleteTake: vi.fn(), dropPart: vi.fn(), settled: vi.fn() }));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ deleteRecordingTakeAction: h.deleteTake }));
vi.mock("@/lib/notes/recording-queue", () => ({
  dropPart: h.dropPart,
  flushSettled: h.settled,
  NOTE_GONE: "That note is no longer there. Reload the page.",
}));

import NoteRecordings, { WaitingNotice } from "./NoteRecordings";

const NOTE = "6f1d2c3b-4a59-4e8f-9a7b-1c2d3e4f5a6b";
const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const UPLOADING = "Still uploading from the phone it was recorded on";

const rec = (id: string, extra: Partial<NoteRecording> = {}): NoteRecording => ({
  id,
  takeId: T1,
  part: 1,
  url: `https://storage.test/sign/${id}.m4a`,
  mimeType: "audio/mp4",
  durationMs: 300_000,
  recordedAt: "2027-07-09T13:02:00Z",
  transcript: null,
  status: "done",
  ...extra,
});

const waiting = (id: string, extra: Partial<WaitingPart> = {}): WaitingPart => ({
  id,
  takeId: T2,
  part: 1,
  mimeType: "audio/mp4",
  durationMs: 61_000,
  recordedAt: "2027-07-09T15:00:00Z",
  sizeBytes: 3,
  owner: "a1b2c3d4e5f60718",
  itemId: "i1",
  noteId: NOTE,
  blob: new Blob(["abc"]),
  refused: null,
  ...extra,
});

type Props = Parameters<typeof NoteRecordings>[0];
function show(props: Partial<Props> = {}) {
  const onChanged = vi.fn();
  const view = render(
    <NoteRecordings recordings={[]} waiting={[]} canEdit={false} canRetry={false} noteId={NOTE} surface="calendar" timeZone="America/Sao_Paulo" onChanged={onChanged} {...props} />,
  );
  return { ...view, onChanged };
}

const takes = () => within(screen.getByRole("list", { name: "Recordings" })).getAllByRole("listitem");
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  h.deleteTake.mockReset().mockResolvedValue({ ok: true });
  h.dropPart.mockReset().mockResolvedValue(undefined);
  h.settled.mockReset().mockResolvedValue(undefined);
  fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "done", transcript: "Speaker 1: again" }) });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("NoteRecordings", () => {
  it("shows nothing without recordings", () => {
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });

  it("groups parts by take, oldest first, with players and Part i of n", () => {
    show({
      recordings: [
        // A later take, of one part.
        rec("b1", { takeId: T2, recordedAt: "2027-07-09T17:30:00Z", durationMs: 30_000 }),
        // A take of three parts, listed out of order: 5 min + 5 min + 2 min 10 s = 13 min, rounded up.
        rec("a2", { part: 2, recordedAt: "2027-07-09T13:07:00Z" }),
        rec("a1", { part: 1, recordedAt: "2027-07-09T13:02:00Z" }),
        rec("a3", { part: 3, recordedAt: "2027-07-09T13:12:00Z", durationMs: 130_000 }),
      ],
    });
    const [first, second] = takes();
    // The start time on the trip's clock (São Paulo, UTC−3).
    expect(within(first).getByText("Recording · 13 min · 10:02")).toBeInTheDocument();
    const players = first.querySelectorAll("audio");
    expect([...players].map((a) => a.getAttribute("src"))).toEqual([
      "https://storage.test/sign/a1.m4a",
      "https://storage.test/sign/a2.m4a",
      "https://storage.test/sign/a3.m4a",
    ]);
    expect([...players].map((a) => a.getAttribute("aria-label"))).toEqual(["Part 1 of 3", "Part 2 of 3", "Part 3 of 3"]);
    expect(players[0]).toHaveAttribute("controls");
    expect(players[0]).toHaveAttribute("preload", "none");
    expect(within(first).getByText("Part 2 of 3")).toBeInTheDocument();
    // Under a minute still counts as one; a single part is just the recording.
    expect(within(second).getByText("Recording · 1 min · 14:30")).toBeInTheDocument();
    expect(within(second).getByLabelText("Recording").tagName).toBe("AUDIO");
    expect(within(second).queryByText(/Part 1 of/)).toBeNull();
  });

  it("uses the clock it is given", () => {
    show({ recordings: [rec("a1")], timeZone: "Europe/Amsterdam" });
    expect(screen.getByText("Recording · 5 min · 15:02")).toBeInTheDocument();
  });

  it("Transcript shows the parts' text joined in order", () => {
    show({
      recordings: [
        rec("a2", { part: 2, recordedAt: "2027-07-09T13:07:00Z", transcript: "Speaker 1: second" }),
        rec("a1", { part: 1, transcript: "Speaker 1: first\nSpeaker 2: reply" }),
      ],
    });
    const toggle = screen.getByRole("button", { name: "Transcript" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/Speaker 1: first/)).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const text = screen.getByText(/Speaker 1: first/);
    expect(text.textContent).toBe("Speaker 1: first\nSpeaker 2: reply\n\nSpeaker 1: second");
    fireEvent.click(toggle);
    expect(screen.queryByText(/Speaker 1: first/)).toBeNull();
  });

  it("Transcript marks each part not typed up in its place, and leaves out parts with no speech", () => {
    show({
      recordings: [
        rec("a1", { part: 1, transcript: "Speaker 1: first" }),
        rec("a2", { part: 2, status: "failed", recordedAt: "2027-07-09T13:07:00Z" }),
        rec("a3", { part: 3, status: "empty", recordedAt: "2027-07-09T13:12:00Z" }),
        rec("a4", { part: 4, status: "pending", recordedAt: "2027-07-09T13:17:00Z" }),
      ],
      // Part 5 hasn't left this phone yet.
      waiting: [waiting("a5", { takeId: T1, part: 5, recordedAt: "2027-07-09T13:22:00Z" })],
    });
    fireEvent.click(screen.getByRole("button", { name: "Transcript" }));
    const text = screen.getByText(/Speaker 1: first/);
    expect(text.textContent).toBe("Speaker 1: first\n\n[Part 2 not typed up]\n\n[Part 4 not typed up]\n\n[Part 5 not typed up]");
  });

  it("offers no Transcript before any part is typed up", () => {
    show({ recordings: [rec("a1", { status: "pending" })] });
    expect(screen.queryByRole("button", { name: "Transcript" })).toBeNull();
  });

  it("shows each part's status", () => {
    show({
      recordings: [
        rec("a1", { part: 1, status: "pending" }),
        rec("a2", { part: 2, status: "empty", recordedAt: "2027-07-09T13:07:00Z" }),
        rec("a3", { part: 3, status: "failed", recordedAt: "2027-07-09T13:12:00Z" }),
      ],
    });
    expect(screen.getByText("Typing up…")).toBeInTheDocument();
    expect(screen.getByText("No speech in this part")).toBeInTheDocument();
    expect(screen.getByText("Couldn't type up this part")).toBeInTheDocument();
    // Only staff or the author may ask again.
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("a failed part offers Try again, which posts to the transcribe route", async () => {
    const { onChanged } = show({ recordings: [rec("a1", { status: "failed" })], canRetry: true });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/visit-notes/recordings/a1/transcribe", { method: "POST" });
    expect(screen.getByText("Typing up…")).toBeInTheDocument();
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(screen.queryByText("Couldn't type up this part")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Transcript" }));
    expect(screen.getByText("Speaker 1: again")).toBeInTheDocument();
  });

  it("a Try again with no signal shows the part as failed again", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    show({ recordings: [rec("a1", { status: "failed" })], canRetry: true });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Couldn't type up this part")).toBeInTheDocument();
  });

  it("waiting parts show as still uploading", () => {
    show({
      // The server has a row for a1 but no file yet; a2 has not reached it.
      recordings: [rec("a1", { url: null, status: "pending" })],
      waiting: [waiting("a1", { takeId: T1, recordedAt: "2027-07-09T13:02:00Z", durationMs: 300_000 }), waiting("a2", { takeId: T1, part: 2, recordedAt: "2027-07-09T13:07:00Z" })],
    });
    const [take] = takes();
    expect(takes()).toHaveLength(1);
    expect(within(take).getAllByText(UPLOADING)).toHaveLength(2);
    expect(within(take).getByText("Part 2 of 2")).toBeInTheDocument();
    expect(within(take).queryByText("Typing up…")).toBeNull();
    expect(take.querySelector("audio")).toBeNull();
    expect(within(take).getByText("Recording · 7 min · 10:02")).toBeInTheDocument();
  });

  it("a part uploaded from here plays from the server", () => {
    show({ recordings: [rec("a1", { status: "pending" })], waiting: [waiting("a1", { takeId: T1 })] });
    expect(screen.queryByText(UPLOADING)).toBeNull();
    expect(screen.getByLabelText("Recording")).toHaveAttribute("src", "https://storage.test/sign/a1.m4a");
  });

  it("a refused part shows the server's message with Remove from this phone", async () => {
    const refused = "That note is no longer there. Reload the page.";
    show({ waiting: [waiting("w1", { refused })], canEdit: true });
    expect(screen.getByText(refused)).toBeInTheDocument();
    expect(screen.queryByText(UPLOADING)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove from this phone" }));
    await waitFor(() => expect(h.dropPart).toHaveBeenCalledWith("w1"));
  });

  it("Remove asks, then deletes the take and reloads", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { onChanged } = show({
      recordings: [rec("a1"), rec("b1", { takeId: T2, recordedAt: "2027-07-09T17:30:00Z" })],
      // A part of the first take still on this phone goes with it.
      waiting: [waiting("a2", { takeId: T1, part: 2, recordedAt: "2027-07-09T13:07:00Z" })],
      canEdit: true,
    });
    fireEvent.click(screen.getByRole("button", { name: "Remove recording 1" }));
    expect(confirm).toHaveBeenLastCalledWith("Remove this recording?");
    expect(h.deleteTake).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Remove recording 1" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(h.deleteTake).toHaveBeenCalledWith(NOTE, T1);
    expect(h.dropPart).toHaveBeenCalledWith("a2");
    // This phone's part goes first, and an upload under way ends, so nothing of the take goes up after it is deleted.
    expect(h.dropPart.mock.invocationCallOrder[0]).toBeLessThan(h.settled.mock.invocationCallOrder[0]);
    expect(h.settled.mock.invocationCallOrder[0]).toBeLessThan(h.deleteTake.mock.invocationCallOrder[0]);
    // Gone until the reload says otherwise; the other take stays.
    expect(takes()).toHaveLength(1);
    expect(within(takes()[0]).getByText("Recording · 5 min · 14:30")).toBeInTheDocument();
  });

  it("Remove waits for an upload under way before deleting the take on the server, saying Removing…", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    let uploaded!: () => void;
    h.settled.mockReturnValue(new Promise<void>((resolve) => (uploaded = resolve)));
    const { onChanged } = show({ recordings: [rec("a1")], waiting: [waiting("a2", { takeId: T1, part: 2 })], canEdit: true });
    fireEvent.click(screen.getByRole("button", { name: "Remove recording 1" }));
    await waitFor(() => expect(h.settled).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(h.deleteTake).not.toHaveBeenCalled();
    const busy = screen.getByRole("button", { name: "Removing…" });
    expect(busy).toBeDisabled();
    await act(async () => uploaded());
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(h.deleteTake).toHaveBeenCalledWith(NOTE, T1);
  });

  it("Remove on a take only on this phone drops it here, then makes sure none of it went up", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    // The note isn't on the server: nothing of the take can be either.
    h.deleteTake.mockResolvedValue({ ok: false, error: "That note is no longer there. Reload the page." });
    const { onChanged } = show({ waiting: [waiting("w1"), waiting("w2", { part: 2 })], canEdit: true });
    fireEvent.click(screen.getByRole("button", { name: "Remove recording 1" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(h.dropPart.mock.calls.map((c) => c[0])).toEqual(["w1", "w2"]);
    expect(h.deleteTake).toHaveBeenCalledWith(NOTE, T2);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("list", { name: "Recordings" })).toBeNull();
  });

  it("Remove on a take only on this phone, with no signal, still removes it here", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteTake.mockRejectedValue(new TypeError("Failed to fetch"));
    const { onChanged } = show({ waiting: [waiting("w1")], canEdit: true });
    fireEvent.click(screen.getByRole("button", { name: "Remove recording 1" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(h.dropPart).toHaveBeenCalledWith("w1");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Remove of a take on the server, with no signal, says so and keeps it", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteTake.mockRejectedValue(new TypeError("Failed to fetch"));
    show({ recordings: [rec("a1")], canEdit: true });
    fireEvent.click(screen.getByRole("button", { name: "Remove recording 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No signal? That didn't go through. Try again.");
    expect(takes()).toHaveLength(1);
  });

  it("shows why a recording couldn't be removed, and keeps it", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    h.deleteTake.mockResolvedValue({ ok: false, error: "Only the author can change this note." });
    show({ recordings: [rec("a1")], canEdit: true });
    fireEvent.click(screen.getByRole("button", { name: "Remove recording 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only the author can change this note.");
    expect(takes()).toHaveLength(1);
  });

  it("offers no Remove to someone who can't edit", () => {
    show({ recordings: [rec("a1")] });
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  });

  it("asks once for fresh links when a part's link no longer plays", () => {
    const onLinksExpired = vi.fn();
    show({ recordings: [rec("a1")], onLinksExpired });
    const player = screen.getByLabelText("Recording");
    fireEvent.error(player);
    fireEvent.error(player);
    expect(onLinksExpired).toHaveBeenCalledTimes(1);
  });

  it("uses the trip page's colours on the trip surface", () => {
    const { container } = show({ recordings: [rec("a1", { status: "failed" })], canEdit: true, canRetry: true, surface: "trip" });
    expect(container.innerHTML).toContain("it-");
    expect(container.innerHTML).not.toContain("cal-");
  });
});

describe("WaitingNotice", () => {
  it("counts recordings, not parts, and Try again asks for an upload", () => {
    const onRetry = vi.fn();
    const view = render(<WaitingNotice parts={[waiting("w1"), waiting("w2", { part: 2 })]} surface="calendar" onRetry={onRetry} />);
    expect(screen.getByText("1 recording waiting to upload from this computer")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    view.rerender(<WaitingNotice parts={[waiting("w1"), waiting("w3", { takeId: T1 })]} surface="calendar" onRetry={onRetry} />);
    expect(screen.getByText("2 recordings waiting to upload from this computer")).toBeInTheDocument();
  });

  it("counts notes and recordings, either half alone when the other is 0", () => {
    const { rerender } = render(<WaitingNotice parts={[waiting("w1")]} notes={2} surface="calendar" onRetry={() => {}} />);
    expect(screen.getByText("2 notes and 1 recording waiting to upload from this computer")).toBeInTheDocument();
    rerender(<WaitingNotice parts={[]} notes={1} surface="calendar" onRetry={() => {}} />);
    expect(screen.getByText("1 note waiting to upload from this computer")).toBeInTheDocument();
    rerender(<WaitingNotice parts={[waiting("w1"), waiting("w3", { takeId: T1 })]} notes={0} surface="calendar" onRetry={() => {}} />);
    expect(screen.getByText("2 recordings waiting to upload from this computer")).toBeInTheDocument();
  });

  it("shows nothing when nothing waits", () => {
    const { container } = render(<WaitingNotice parts={[]} surface="calendar" onRetry={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a refused recording with the server's message and Remove from this phone", async () => {
    const refused = "This note has 5 hours of recordings. Start a new note to record more.";
    render(<WaitingNotice parts={[waiting("w1", { refused }), waiting("w2", { part: 2, refused }), waiting("w3", { takeId: T1 })]} surface="calendar" onRetry={() => {}} />);
    // The refused one doesn't count as waiting.
    expect(screen.getByText("1 recording waiting to upload from this computer")).toBeInTheDocument();
    expect(screen.getAllByText(refused)).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove from this phone" }));
    });
    expect(h.dropPart.mock.calls.map((c) => c[0])).toEqual(["w1", "w2"]);
  });
});
