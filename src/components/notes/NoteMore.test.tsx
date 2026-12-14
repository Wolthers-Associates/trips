import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import NoteScreen from "./NoteScreen";
import NoteMore from "./NoteMore";

describe("NoteMore", () => {
  it("opens a menu of its items, runs the one picked and closes", () => {
    const remove = vi.fn();
    render(<NoteMore surface="calendar" items={[{ label: "Delete this note", danger: true, onSelect: remove }]} />);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this note" }));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes on a tap outside, and on Escape without closing the note screen under it", () => {
    const onClose = vi.fn();
    render(
      <NoteScreen label="Note" title="Cooxupé" when="" surface="calendar" onClose={onClose} actions={<NoteMore surface="calendar" items={[{ label: "Delete this note", onSelect: () => {} }]} />} footer={null}>
        <p>Body</p>
      </NoteScreen>,
    );
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.pointerDown(screen.getByText("Body"));
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Delete this note" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    // With the menu shut, Escape is the screen's again.
    fireEvent.keyDown(screen.getByRole("button", { name: "More" }), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows nothing with no items, and the trip page's colours on the trip surface", () => {
    const { container, rerender } = render(<NoteMore surface="trip" items={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<NoteMore surface="trip" items={[{ label: "Delete this note", danger: true, onSelect: () => {} }]} />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(container.innerHTML).toContain("it-");
    expect(container.innerHTML).not.toContain("cal-");
  });
});
