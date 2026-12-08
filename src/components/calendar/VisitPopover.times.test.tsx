// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const h = vi.hoisted(() => ({ times: vi.fn(), status: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: vi.fn(), createSiteAction: vi.fn() }));
vi.mock("@/app/trips/[key]/actions", () => ({
  setVisitTimesAction: h.times,
  setVisitStatusAction: h.status,
  setVisitLocationAction: vi.fn(),
  setVisitHostAction: vi.fn(),
  addVisitHostAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("./SupplierCard", () => ({ default: () => null }));
vi.mock("@/components/notes/VisitNotes", () => ({ default: () => null }));
import { item } from "@/test/trip-fixture";
import VisitPopover from "./VisitPopover";

const visit = item({ id: "v1", kind: "visit", title: "Cooxupé", companyId: null, status: "proposed", day: "2026-12-14", startMin: 600, endMin: 690 });
const starts = () => screen.getByLabelText("Starts") as HTMLInputElement;
const ends = () => screen.getByLabelText("Ends") as HTMLInputElement;
const allDay = () => screen.getByRole("checkbox", { name: "All day" }) as HTMLInputElement;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

beforeEach(() => {
  h.times.mockResolvedValue({ ok: true });
  h.status.mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ locations: [] }) })));
});
afterEach(() => {
  cleanup();
  Object.values(h).forEach((m) => m.mockReset());
  vi.unstubAllGlobals();
});

describe("VisitPopover times", () => {
  it("shows the visit's times, and saves a changed end with the action", async () => {
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    expect(starts().value).toBe("10:00");
    expect(ends().value).toBe("11:30");
    expect(allDay().checked).toBe(false);
    fireEvent.change(ends(), { target: { value: "12:00" } });
    save();
    await waitFor(() => expect(h.times).toHaveBeenCalledWith("v1", 600, 720));
    await waitFor(() => expect(h.status).toHaveBeenCalled());
  });

  it("moves Ends with Starts until Ends is edited by hand", () => {
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    fireEvent.change(starts(), { target: { value: "11:00" } });
    expect(ends().value).toBe("12:30");
    fireEvent.change(ends(), { target: { value: "15:00" } });
    fireEvent.change(starts(), { target: { value: "09:00" } });
    expect(ends().value).toBe("15:00");
  });

  it("All day sets 09:00 to 18:00 with the inputs still editable; unticking puts the times back", async () => {
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    fireEvent.click(allDay());
    expect(allDay().checked).toBe(true);
    expect(starts().value).toBe("09:00");
    expect(ends().value).toBe("18:00");
    expect(starts().disabled).toBe(false);
    save();
    await waitFor(() => expect(h.times).toHaveBeenCalledWith("v1", 540, 1080));
    fireEvent.click(allDay());
    expect(starts().value).toBe("10:00");
    expect(ends().value).toBe("11:30");
  });

  it("is ticked when the visit is exactly 09:00 to 18:00", () => {
    render(<VisitPopover item={{ ...visit, startMin: 540, endMin: 1080 }} tripKey="K" onClose={() => {}} />);
    expect(allDay().checked).toBe(true);
  });

  it("stays ticked while the all-day hours are changed by hand", () => {
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    fireEvent.click(allDay());
    fireEvent.change(ends(), { target: { value: "17:30" } });
    expect(allDay().checked).toBe(true);
    expect(ends().value).toBe("17:30");
  });

  it("leaves the times alone when they were not changed", async () => {
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    save();
    await waitFor(() => expect(h.status).toHaveBeenCalled());
    expect(h.times).not.toHaveBeenCalled();
  });

  it("shows the action's error and does not save the status", async () => {
    h.times.mockResolvedValue({ ok: false, error: "Ends before it starts." });
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    fireEvent.change(ends(), { target: { value: "09:00" } });
    save();
    expect(await screen.findByText("Ends before it starts.")).toBeInTheDocument();
    expect(h.status).not.toHaveBeenCalled();
  });

  it("refreshes after the times save even when the status save then fails", async () => {
    h.status.mockResolvedValue({ ok: false, error: "nope" });
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    fireEvent.change(ends(), { target: { value: "12:00" } });
    save();
    expect(await screen.findByText("nope")).toBeInTheDocument();
    expect(h.refresh).toHaveBeenCalled();
  });
});
