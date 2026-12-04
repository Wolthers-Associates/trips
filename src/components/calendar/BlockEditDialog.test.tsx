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
  render(<BlockEditDialog item={item} days={days} onChangePlace={onChangePlace} onClose={onClose} />);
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
    expect(updateBlockAction).toHaveBeenCalledWith("i1", { title: "Hotel Sol", day: "2026-12-15", startMin: 330, endMin: 360, notes: "Gate code 12" });
    expect(refresh).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the server's error", async () => {
    updateBlockAction.mockResolvedValue({ ok: false, error: "Ends before it starts." });
    const { onClose } = setup();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(screen.getByText("Ends before it starts.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Change place… calls onChangePlace", () => {
    const { onChangePlace } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Change place…" }));
    expect(onChangePlace).toHaveBeenCalled();
  });

  it("Escape closes", () => {
    const { onClose } = setup();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("Close has a touch tap target", () => {
    setup();
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("[@media(hover:none)]:min-h-11");
  });
});
