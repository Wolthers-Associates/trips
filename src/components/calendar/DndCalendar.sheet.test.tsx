// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { memo } from "react";
import { johJohTrip } from "@/test/trip-fixture";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: vi.fn(), createSiteAction: vi.fn() }));
vi.mock("@/app/trips/[key]/actions", () => ({
  addVisitAction: vi.fn(),
  moveItemAction: vi.fn(),
  setOvernightAction: vi.fn(),
  planTripAction: vi.fn(),
  renameTripKeyAction: vi.fn(),
  setStageAction: vi.fn(),
  setVisitStatusAction: vi.fn(),
  setVisitLocationAction: vi.fn(),
  setMealPlaceAction: vi.fn(),
  suggestPlacesAction: vi.fn().mockResolvedValue({ ok: true, value: [] }),
}));
vi.mock("@/app/trips/[key]/block-actions", () => ({
  addBlockAction: vi.fn(),
  updateBlockAction: vi.fn(),
  searchPlacesTextAction: vi.fn(),
  deleteItemAction: vi.fn().mockResolvedValue({ ok: true }),
  addMealAction: vi.fn().mockResolvedValue({ ok: true, value: { id: "new-lunch" } }),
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
  setArriveByAction: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: vi.fn(), deleteRecordingTakeAction: vi.fn() }));
vi.mock("@/app/trips/[key]/day-actions", () => ({ changeTripDaysAction: vi.fn() }));

// The list counts its renders: it must not render again while a finger moves on the sheet's handle.
const renders = vi.hoisted(() => ({ count: 0 }));
vi.mock("./SupplierPanel", () => ({
  default: memo(function CountingPanel() {
    renders.count++;
    return <p>The list</p>;
  }),
}));

import DndCalendar from "./DndCalendar";

// jsdom has no PointerEvent: a MouseEvent carries clientY.
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}

describe("DndCalendar's supplier sheet", () => {
  const Original = window.PointerEvent;
  beforeEach(() => {
    window.PointerEvent = TestPointerEvent as unknown as typeof PointerEvent;
  });
  afterEach(() => {
    window.PointerEvent = Original;
  });

  it("doesn't render the list again on every move of a finger on the handle", () => {
    const { container } = render(<DndCalendar trip={johJohTrip()} suggestions={[]} />);
    const handle = container.querySelector<HTMLElement>("[data-supplier-sheet] [data-sheet-handle]")!;
    fireEvent.pointerDown(handle, { clientY: 400 });
    // Pulled up a little: the list now shows (no longer the peek), one render for that.
    fireEvent.pointerMove(handle, { clientY: 390 });
    const before = renders.count;
    for (let y = 380; y > 300; y -= 10) fireEvent.pointerMove(handle, { clientY: y });
    expect(renders.count).toBe(before);
    fireEvent.pointerUp(handle, { clientY: 300 });
  });
});
