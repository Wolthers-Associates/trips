import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const updateBlockAction = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/trips/[key]/block-actions", () => ({ updateBlockAction: (...a: unknown[]) => updateBlockAction(...a) }));

import BlockEditDialog from "./BlockEditDialog";
import type { PlanItem } from "@/lib/trips/types";

const item = {
  id: "i1", groupId: "g", day: "2026-12-14", kind: "stop", startMin: 300, endMin: 330, title: "Hotel Sol", subtitle: null, companyId: null,
  place: { label: "Hotel Sol", lat: 0, lng: 0, town: "Franca" }, notes: null,
} as unknown as PlanItem;
const days = ["2026-12-14", "2026-12-15"];

function setup(onClose = vi.fn(), onChangePlace = vi.fn()) {
  render(<BlockEditDialog tripKey="K" item={item} days={days} onChangePlace={onChangePlace} onClose={onClose} />);
  return { onClose, onChangePlace };
}

describe("BlockEditDialog", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("is labelled by the title", () => {
    setup();
    expect(screen.getByRole("dialog", { name: "Edit Hotel Sol" })).toBeTruthy();
  });

  it("saves times as minutes", async () => {
    updateBlockAction.mockResolvedValue({ ok: true });
    const { onClose } = setup();
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "05:30" } });
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "06:00" } });
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2026-12-15" } });
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Gate code 12" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    await vi.waitFor(() => expect(updateBlockAction).toHaveBeenCalledWith("i1", { title: "Hotel Sol", day: "2026-12-15", startMin: 330, endMin: 360, notes: "Gate code 12" }));
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("moves Ends with Starts, keeping the length", async () => {
    updateBlockAction.mockResolvedValue({ ok: true });
    setup();
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "07:00" } });
    expect(screen.getByLabelText("Ends")).toHaveValue("07:30");
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "04:45" } });
    expect(screen.getByLabelText("Ends")).toHaveValue("05:15");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    await vi.waitFor(() => expect(updateBlockAction).toHaveBeenCalledWith("i1", expect.objectContaining({ startMin: 285, endMin: 315 })));
  });

  it("keeps an Ends typed by hand when Starts changes", async () => {
    updateBlockAction.mockResolvedValue({ ok: true });
    setup();
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "06:15" } });
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "05:30" } });
    expect(screen.getByLabelText("Ends")).toHaveValue("06:15");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    await vi.waitFor(() => expect(updateBlockAction).toHaveBeenCalledWith("i1", expect.objectContaining({ startMin: 330, endMin: 375 })));
  });

  it("won't save a cleared time, and says so", async () => {
    const { onClose } = setup();
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "" } });
    expect(screen.getByLabelText("Ends")).toHaveValue("05:30");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(updateBlockAction).not.toHaveBeenCalled();
    expect(screen.getByText("Fill in both times.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows values in ink, not in the label's grey, and focuses the title", () => {
    setup();
    for (const label of ["Title", "Day", "Starts", "Ends", "Notes"]) expect(screen.getByLabelText(label)).toHaveClass("text-cal-ink");
    expect(document.activeElement).toBe(screen.getByLabelText("Title"));
  });

  it("shows the server's error", async () => {
    updateBlockAction.mockResolvedValue({ ok: false, error: "Ends before it starts." });
    const { onClose } = setup();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(screen.getByText("Ends before it starts.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Change place… calls onChangePlace", async () => {
    const { onChangePlace } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Change place…" }));
    expect(onChangePlace).toHaveBeenCalled();
  });

  it("Escape closes", async () => {
    const { onClose } = setup();
    fireEvent.keyDown(document, { key: "Escape" });
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("Close has a touch tap target", () => {
    setup();
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("[@media(hover:none)]:min-h-11");
  });
});
