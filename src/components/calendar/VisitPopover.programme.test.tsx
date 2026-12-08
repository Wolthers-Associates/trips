// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const h = vi.hoisted(() => ({ times: vi.fn(), status: vi.fn(), programme: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: vi.fn(), createSiteAction: vi.fn() }));
vi.mock("@/app/trips/[key]/actions", () => ({
  setVisitTimesAction: h.times,
  setVisitStatusAction: h.status,
  setVisitProgrammeAction: h.programme,
  setVisitLocationAction: vi.fn(),
  setVisitHostAction: vi.fn(),
  addVisitHostAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("./SupplierCard", () => ({ default: () => null }));
vi.mock("@/components/notes/VisitNotes", () => ({ default: () => null }));
import { item } from "@/test/trip-fixture";
import VisitPopover from "./VisitPopover";

const visit = item({
  id: "v1", kind: "visit", title: "Cooxupé", companyId: null, status: "confirmed", day: "2026-12-15", startMin: 540, endMin: 1080,
  programme: [{ at: 0, label: "Quality department", person: "Paulo Souza" }],
});
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

beforeEach(() => {
  h.times.mockResolvedValue({ ok: true });
  h.status.mockResolvedValue({ ok: true });
  h.programme.mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ locations: [], groups: [] }) })));
});
afterEach(() => {
  cleanup();
  Object.values(h).forEach((m) => m.mockReset());
  vi.unstubAllGlobals();
});

describe("VisitPopover programme", () => {
  it("shows the saved programme and leaves it alone when unchanged", async () => {
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    expect((screen.getByLabelText("Part 1 time") as HTMLInputElement).value).toBe("09:00");
    expect((screen.getByLabelText("Part 1") as HTMLInputElement).value).toBe("Quality department");
    expect((screen.getByLabelText("Part 1 with") as HTMLInputElement).value).toBe("Paulo Souza");
    save();
    await waitFor(() => expect(h.status).toHaveBeenCalled());
    expect(h.programme).not.toHaveBeenCalled();
  });

  it("adds parts an hour apart and saves them as minutes after the visit starts", async () => {
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "+ Add to the programme" }));
    expect((screen.getByLabelText("Part 2 time") as HTMLInputElement).value).toBe("10:00");
    fireEvent.change(screen.getByLabelText("Part 2 time"), { target: { value: "12:00" } });
    fireEvent.change(screen.getByLabelText("Part 2"), { target: { value: "Lunch" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Add to the programme" }));
    fireEvent.change(screen.getByLabelText("Part 3 time"), { target: { value: "13:30" } });
    fireEvent.change(screen.getByLabelText("Part 3"), { target: { value: "Presentations" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a person to part 3" }));
    fireEvent.change(screen.getByLabelText("Part 3 with"), { target: { value: "Marcos" } });
    save();
    await waitFor(() =>
      expect(h.programme).toHaveBeenCalledWith("v1", [
        { at: 0, label: "Quality department", person: "Paulo Souza" },
        { at: 180, label: "Lunch", person: null },
        { at: 270, label: "Presentations", person: "Marcos" },
      ]),
    );
  });

  it("refuses a part outside the visit and saves nothing", async () => {
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Part 1 time"), { target: { value: "08:00" } });
    save();
    expect(await screen.findByText("Programme times must fall within the visit (09:00–18:00).")).toBeInTheDocument();
    expect(h.programme).not.toHaveBeenCalled();
    expect(h.status).not.toHaveBeenCalled();
  });

  it("moves the parts with Starts, and clears the programme when every part is removed", async () => {
    render(<VisitPopover item={visit} tripKey="K" onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "10:00" } });
    expect((screen.getByLabelText("Part 1 time") as HTMLInputElement).value).toBe("10:00");
    fireEvent.click(screen.getByRole("button", { name: "Remove part 1" }));
    save();
    await waitFor(() => expect(h.programme).toHaveBeenCalledWith("v1", []));
  });
});
