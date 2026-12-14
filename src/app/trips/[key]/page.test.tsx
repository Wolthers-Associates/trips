import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Viewer } from "@/lib/auth/viewer";
import type { VisitNote } from "@/lib/notes/types";
import { johJohTrip } from "@/test/trip-fixture";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: vi.fn() }));
vi.mock("@/lib/auth/client-access", () => ({ clientAccess: vi.fn(), normaliseEmail: (e: string) => e.trim().toLowerCase() }));
vi.mock("@/lib/trips/keys", () => ({ decodeKeyParam: (k: string) => k, resolveTripKey: vi.fn() }));
vi.mock("@/lib/trips/load", () => ({ loadTripView: vi.fn() }));
vi.mock("@/lib/trips/comments", () => ({ listComments: vi.fn(async () => []) }));
vi.mock("@/lib/weather/trip-weather", () => ({ tripWeather: vi.fn(async () => ({})) }));
vi.mock("@/lib/notes/load", () => ({ notesForItems: vi.fn(), meetingNotesFor: vi.fn() }));
vi.mock("@/components/itinerary/RouteMap", () => ({ default: () => null }));
vi.mock("@/components/itinerary/CommentsSection", () => ({ default: () => null }));
vi.mock("@/app/trips/[key]/note-actions", () => ({
  saveVisitNoteAction: vi.fn(),
  deleteVisitNoteAction: vi.fn(),
  photoUploadsAction: vi.fn(),
  deletePhotoAction: vi.fn(),
  setTranscriptAction: vi.fn(),
}));
vi.mock("@/lib/notes/resize", () => ({ resizeToJpeg: vi.fn() }));
vi.mock("@/lib/notes/upload", () => ({ uploadNotePhoto: vi.fn() }));

import { getViewer } from "@/lib/auth/viewer";
import { clientAccess } from "@/lib/auth/client-access";
import { meetingNotesFor, notesForItems } from "@/lib/notes/load";
import { storedNotes } from "@/lib/notes/note-store";
import { resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";
import TripItineraryPage from "./page";

const viewer = vi.mocked(getViewer);
const access = vi.mocked(clientAccess);
const notesFor = vi.mocked(notesForItems);
const meetingsFor = vi.mocked(meetingNotesFor);

const client: Viewer = { kind: "client", userId: "u2", email: "thomas@johjoh.com" };
const staff: Viewer = { kind: "staff", profileId: "u1", name: "Daniel Wolthers", email: "daniel@wolthers.com" };

// Cooxupé and the Exporter are company visits; the Farm visit is free text.
const trip = johJohTrip();
trip.items[2].companyId = "c-coox";
trip.items[6].companyId = "c-exp";
const [coox, exporter] = [trip.items[2], trip.items[6]];

const SECRET = "Bought 300 bags at 1,450";
const PHOTO_URL = "https://project.supabase.co/storage/v1/object/sign/visit-note-photos/n1/p1.jpg?token=t";
const note: VisitNote = {
  id: "n1",
  kind: "visit",
  meeting: null,
  planItemId: coox.id,
  companyId: "c-coox",
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: SECRET }] }] },
  text: SECRET,
  template: null,
  shareWithHost: false,
  authorName: "Daniel Wolthers",
  mine: false,
  canEdit: false,
  canDelete: false,
  createdAt: "2027-07-06T18:00:00Z",
  updatedAt: "2027-07-06T18:00:00Z",
  photos: [{ id: "p1", url: PHOTO_URL, thumbUrl: PHOTO_URL.replace("p1.jpg", "p1.thumb.jpg"), width: 800, height: 600, transcript: "Safra 26/27", status: "done" }],
  recordings: [],
  cropEstimate: null,
};

const PLAN = "Push them on the 17/18 screen";
const meetingNote: VisitNote = {
  ...note,
  id: "m1",
  kind: "meeting",
  planItemId: null,
  companyId: null,
  meeting: { title: "Dinner with the buyers", companyId: null, companyName: null },
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: PLAN }] }] },
  text: PLAN,
  shareWithHost: true,
  photos: [],
};
const MEETING_DAY = "meeting:t1:2027-07-07";

const open = async () => render(await TripItineraryPage({ params: Promise.resolve({ key: "JOH-JUL27" }) }));
const sections = () => screen.queryAllByRole("region", { name: "Notes" });
const meetingParts = () => screen.queryAllByRole("region", { name: "Meetings" });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  vi.clearAllMocks();
  vi.mocked(resolveTripKey).mockResolvedValue({ tripId: "t1", canonicalKey: "JOH-JUL27", isAlias: false });
  vi.mocked(loadTripView).mockResolvedValue(trip);
  notesFor.mockResolvedValue({ [coox.id]: [note] });
  meetingsFor.mockResolvedValue({});
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the trip page's notes", () => {
  it("gives a link-only visitor no notes: none are read, and neither a note's text nor a photo link is in the page", async () => {
    viewer.mockResolvedValue({ kind: "public" });
    const { container } = await open();
    expect(screen.getByText("Cooxupé")).toBeInTheDocument();
    expect(notesFor).not.toHaveBeenCalled();
    expect(sections()).toHaveLength(0);
    expect(container.ownerDocument.body.innerHTML).not.toContain(SECRET);
    expect(container.ownerDocument.body.innerHTML).not.toContain("visit-note-photos");
  });

  it("shows a client on the trip the Notes section under each company visit, with that visit's notes", async () => {
    viewer.mockResolvedValue(client);
    access.mockResolvedValue({ tripIds: ["t1"], companyIds: ["c-joh"], name: "Thomas Johansson" });
    await open();
    expect(notesFor).toHaveBeenCalledTimes(1);
    const [ids, reader] = notesFor.mock.calls[0];
    expect(ids).toEqual([coox.id, exporter.id]);
    expect(reader).toMatchObject({ kind: "client", email: "thomas@johjoh.com", tripIds: ["t1"] });
    const [first, second] = sections();
    expect(first.parentElement!.parentElement!.querySelector("h4")?.textContent).toBe("Cooxupé");
    expect(within(first).getByText(SECRET)).toBeInTheDocument();
    expect(within(first).getByRole("button", { name: "Add a note" })).toBeInTheDocument();
    expect(within(second).queryByText(SECRET)).toBeNull();
    // Who they are is read once, for their name and for the notes.
    expect(access).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Thomas/ })).toBeInTheDocument();
  });

  it("keeps a client's unsent note under an opaque id of theirs, not their email", async () => {
    localStorage.clear();
    viewer.mockResolvedValue(client);
    access.mockResolvedValue({ tripIds: ["t1"], companyIds: ["c-joh"], name: "Thomas Johansson" });
    await open();
    fireEvent.click(within(sections()[1]).getByRole("button", { name: "Add a note" }));
    const box = await screen.findByRole("textbox", { name: "Note" });
    const event = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
    event.clipboardData = { getData: (t: string) => (t === "text/plain" ? "Halfway" : ""), types: ["text/plain"], files: [] };
    act(() => {
      box.dispatchEvent(event);
    });
    const owner = createHash("sha256").update("client:thomas@johjoh.com").digest("hex").slice(0, 16);
    // Kept on this device under that id, and under nothing that names them.
    await waitFor(async () => expect((await storedNotes(owner)).map((n) => n.itemId)).toEqual([exporter.id]));
    expect(await storedNotes("thomas@johjoh.com")).toEqual([]);
    expect(JSON.stringify(await storedNotes(owner))).not.toContain("thomas@johjoh.com");
    expect(Object.keys({ ...localStorage })).toEqual([]);
    localStorage.clear();
  });

  it("lets staff read and write notes", async () => {
    viewer.mockResolvedValue(staff);
    await open();
    expect(notesFor.mock.calls[0][1]).toMatchObject({ kind: "staff", profileId: "u1" });
    expect(within(sections()[0]).getByText(SECRET)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add a note" })).toHaveLength(2);
  });

  it("treats a signed-in client on another trip like a link-only visitor: no notes are read and no Notes section shows", async () => {
    viewer.mockResolvedValue(client);
    access.mockResolvedValue({ tripIds: ["t9"], companyIds: ["c-joh"], name: "Thomas Johansson" });
    const { container } = await open();
    expect(screen.getByText("Cooxupé")).toBeInTheDocument();
    expect(notesFor).not.toHaveBeenCalled();
    expect(sections()).toHaveLength(0);
    expect(container.ownerDocument.body.innerHTML).not.toContain(SECRET);
    // Still signed in: their name shows.
    expect(screen.getByRole("button", { name: /Thomas/ })).toBeInTheDocument();
  });

  it("shows the itinerary without the Notes section when the notes can't be read", async () => {
    viewer.mockResolvedValue(staff);
    notesFor.mockRejectedValue(new Error("Notes read failed: boom"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await open();
    expect(screen.getByText("Cooxupé")).toBeInTheDocument();
    expect(sections()).toHaveLength(0);
    expect(logged).toHaveBeenCalled();
  });

  it("shows the itinerary without the Notes section when who's reading can't be worked out", async () => {
    viewer.mockResolvedValue(client);
    access.mockRejectedValue(new Error("trip_people read failed"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await open();
    expect(screen.getByText("Cooxupé")).toBeInTheDocument();
    expect(notesFor).not.toHaveBeenCalled();
    expect(sections()).toHaveLength(0);
    expect(logged).toHaveBeenCalled();
  });
});

describe("the trip page's meeting notes", () => {
  it("shows a day's meeting notes in that day's card, for staff", async () => {
    viewer.mockResolvedValue(staff);
    meetingsFor.mockResolvedValue({ [MEETING_DAY]: [meetingNote] });
    const { container } = await open();
    expect(meetingsFor).toHaveBeenCalledWith("t1", expect.objectContaining({ kind: "staff", profileId: "u1" }));
    const [part] = meetingParts();
    expect(part.closest("[data-day]")?.getAttribute("data-day")).toBe("2027-07-07");
    expect(within(part).getByText("Dinner with the buyers")).toBeInTheDocument();
    // Before the trip, staff may add one where there is one already.
    expect(within(part).getByRole("button", { name: "Meeting note" })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-day]")).toHaveLength(2);
  });

  it("gives staff today's card during the trip, with nothing planned that day, to write a meeting note", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-07-08T15:00:00Z"));
    try {
      viewer.mockResolvedValue(staff);
      const { container } = await open();
      const today = container.querySelector('[data-day="2027-07-08"]') as HTMLElement;
      expect(within(today).getByText("Today")).toBeInTheDocument();
      expect(within(today).getByRole("button", { name: "Meeting note" })).toBeInTheDocument();
      // The days before have one too; the day after doesn't.
      expect(meetingParts()).toHaveLength(3);
      expect(container.querySelector('[data-day="2027-07-09"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a client on the trip the meeting notes they may read, with no button to write one", async () => {
    viewer.mockResolvedValue(client);
    access.mockResolvedValue({ tripIds: ["t1"], companyIds: ["c-joh"], name: "Thomas Johansson" });
    meetingsFor.mockResolvedValue({ [MEETING_DAY]: [meetingNote] });
    await open();
    expect(meetingsFor.mock.calls[0][1]).toMatchObject({ kind: "client", tripIds: ["t1"] });
    const [part] = meetingParts();
    expect(within(part).getByText("Dinner with the buyers")).toBeInTheDocument();
    expect(within(part).queryByRole("button", { name: /Meeting note/ })).toBeNull();
  });

  it("gives a client no Meetings part on a day with none they may read", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-07-08T15:00:00Z"));
    try {
      viewer.mockResolvedValue(client);
      access.mockResolvedValue({ tripIds: ["t1"], companyIds: ["c-joh"], name: "Thomas Johansson" });
      const { container } = await open();
      expect(meetingParts()).toHaveLength(0);
      expect(container.querySelector('[data-day="2027-07-08"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads none for a link-only visitor, or a client on another trip", async () => {
    viewer.mockResolvedValue({ kind: "public" });
    await open();
    viewer.mockResolvedValue(client);
    access.mockResolvedValue({ tripIds: ["t9"], companyIds: ["c-joh"], name: "Thomas Johansson" });
    await open();
    expect(meetingsFor).not.toHaveBeenCalled();
    expect(meetingParts()).toHaveLength(0);
    expect(document.body.innerHTML).not.toContain(PLAN);
  });

  it("keeps the visit notes when the meeting notes can't be read", async () => {
    viewer.mockResolvedValue(staff);
    meetingsFor.mockRejectedValue(new Error("Meeting notes read failed: column kind does not exist"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await open();
    expect(within(sections()[0]).getByText(SECRET)).toBeInTheDocument();
    expect(meetingParts()).toHaveLength(0);
    expect(logged).toHaveBeenCalledWith("Trip page: meeting notes did not load", expect.any(Error));
  });
});
