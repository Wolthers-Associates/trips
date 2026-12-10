import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: vi.fn(), createSiteAction: vi.fn() }));
vi.mock("@/app/trips/[key]/actions", () => ({
  addVisitAction: vi.fn(),
  moveItemAction: vi.fn(),
  setOvernightAction: vi.fn(),
  planTripAction: vi.fn(),
}));
vi.mock("@/app/trips/[key]/block-actions", () => ({
  addBlockAction: vi.fn(),
  updateBlockAction: vi.fn(),
  searchPlacesTextAction: vi.fn(),
  deleteItemAction: vi.fn(),
  addMealAction: vi.fn(),
}));
// The visit popover's Notes section imports the note actions ("use server"); nothing here saves a note.
vi.mock("@/app/trips/[key]/note-actions", () => ({
  saveVisitNoteAction: vi.fn(),
  deleteVisitNoteAction: vi.fn(),
  photoUploadsAction: vi.fn(),
  deletePhotoAction: vi.fn(),
  setTranscriptAction: vi.fn(),
}));
vi.mock("@/app/trips/[key]/leg-actions", () => ({
  addLegAction: vi.fn(),
  updateLegAction: vi.fn(),
  addEventAction: vi.fn(),
  updateEventAction: vi.fn(),
  addStopByAction: vi.fn(),
  setArriveByAction: vi.fn(),
}));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: vi.fn(), deleteRecordingTakeAction: vi.fn() }));
vi.mock("@/app/trips/[key]/day-actions", () => ({ changeTripDaysAction: vi.fn() }));

import type { PlanItem } from "@/lib/trips/types";
import { currentItem, dragPreview, dropMinutes, landingMin, withMoves } from "./DndCalendar";

describe("dropMinutes", () => {
  it("moves a visit by the dragged distance at the measured scale", () => {
    expect(dropMinutes("item", { startMin: 600, deltaY: 40 }, 40)).toBe(660);
  });
  it("places a dropped supplier by its offset from the column top", () => {
    expect(dropMinutes("supplier", { offsetTop: 80 }, 40)).toBe(420);
  });
  it("starts the day at 05:00, so an early pickup can be placed", () => {
    expect(dropMinutes("supplier", { offsetTop: 0 }, 48)).toBe(300);
  });
});

describe("currentItem", () => {
  const old = { id: "v1", kind: "visit", locationPrecision: "city", place: { town: "Guaxupé" } } as unknown as PlanItem;
  it("gives the open visit as the plan now has it", () => {
    const fresh = { ...old, locationPrecision: "address", place: { town: "Muzambinho" } } as unknown as PlanItem;
    expect(currentItem([{ id: "x" } as PlanItem, fresh], old)).toBe(fresh);
  });
  it("keeps the open visit when the plan no longer has it", () => {
    expect(currentItem([{ id: "x" } as PlanItem], old)).toBe(old);
  });
});

describe("withMoves", () => {
  const visit = { id: "v", groupId: "g1", day: "2027-07-06", kind: "visit", startMin: 540, endMin: 660 } as PlanItem;
  const other = { id: "o", groupId: "g1", day: "2027-07-06", kind: "visit", startMin: 800, endMin: 860 } as PlanItem;

  it("puts a dropped block where it was dropped at once, keeping its length", () => {
    const [moved, kept] = withMoves([visit, other], { v: { day: "2027-07-07", startMin: 600 } });
    expect(moved).toMatchObject({ id: "v", day: "2027-07-07", startMin: 600, endMin: 720 });
    expect(kept).toBe(other);
  });

  it("gives the same plan back when nothing is moving", () => {
    const items = [visit, other];
    expect(withMoves(items, {})).toBe(items);
  });

  it("lands where the server will, on the quarter hour", () => {
    // 100px an hour: 38px down from 09:00 is 09:22.8, which snaps to 09:30.
    expect(landingMin(540, 38, 100)).toBe(570);
  });
});

describe("dragPreview", () => {
  it("gives the time a dragged block lands on, snapped to 15 minutes, keeping its length", () => {
    // 40px an hour: 26px down is 39 minutes, so 10:00 lands at 10:45.
    expect(dragPreview({ startMin: 600, endMin: 690 }, 26, 40)).toBe("10:45–12:15");
    expect(dragPreview({ startMin: 600, endMin: 690 }, -40, 40)).toBe("09:00–10:30");
  });

  it("keeps to the day, and gives a start alone when the block has no end", () => {
    expect(dragPreview({ startMin: 60, endMin: 120 }, -400, 40)).toBe("00:00–01:00");
    expect(dragPreview({ startMin: 600, endMin: null }, 0, 40)).toBe("10:00");
    expect(dragPreview({ startMin: null, endMin: null }, 0, 40)).toBeNull();
  });
});
