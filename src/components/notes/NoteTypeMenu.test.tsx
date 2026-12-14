import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TEMPLATES } from "@/lib/notes/templates";
import NoteTypeMenu from "./NoteTypeMenu";

describe("NoteTypeMenu", () => {
  it("lists the seven types and marks the current one", () => {
    render(<NoteTypeMenu value="swot" surface="calendar" onPick={vi.fn()} />);
    const button = screen.getByRole("button", { name: "SWOT" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    const items = screen.getAllByRole("menuitemradio");
    expect(items).toHaveLength(7);
    expect(items.map((i) => i.textContent?.replace("✓", ""))).toEqual(TEMPLATES.map((t) => t.name));
    expect(items.filter((i) => i.getAttribute("aria-checked") === "true").map((i) => i.textContent?.replace("✓", ""))).toEqual(["SWOT"]);
  });

  it("reads Note type with no type, and picking one calls onPick with its id and closes", () => {
    const onPick = vi.fn();
    render(<NoteTypeMenu value={null} surface="trip" onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "Note type" }));
    expect(screen.queryAllByRole("menuitemradio").filter((i) => i.getAttribute("aria-checked") === "true")).toHaveLength(0);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Meeting minutes" }));
    expect(onPick).toHaveBeenCalledWith("minutes");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes on Escape and on a tap outside, and does not open when disabled", () => {
    const { rerender } = render(<NoteTypeMenu value={null} surface="calendar" onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Note type" }));
    fireEvent.keyDown(screen.getByRole("menuitemradio", { name: "SWOT" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Note type" }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    rerender(<NoteTypeMenu value={null} surface="calendar" onPick={vi.fn()} disabled />);
    expect(screen.getByRole("button", { name: "Note type" })).toBeDisabled();
  });
});
