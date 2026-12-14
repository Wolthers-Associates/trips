import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Section } from "@/lib/notes/sections";
import AddSectionMenu from "./AddSectionMenu";
import SectionChips from "./SectionChips";

const sections: Section[] = [
  { title: "Quality", from: 0, to: 2 },
  { title: "", from: 2, to: 4 },
  { title: "Next steps", from: 4, to: 6 },
];
const props = {
  sections,
  current: 0,
  surface: "calendar" as const,
  editable: true,
  onGo: vi.fn(),
  onMove: vi.fn(),
  add: <AddSectionMenu surface="calendar" staff={false} onAdd={vi.fn()} compact />,
};

describe("SectionChips", () => {
  it("renders the sections and an Add section button with a 44 px target", () => {
    const onGo = vi.fn();
    render(<SectionChips {...props} onGo={onGo} />);
    expect(screen.getByRole("button", { name: "Quality" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Untitled section" })).not.toHaveAttribute("aria-current");
    const addButton = screen.getByRole("button", { name: "Add section" });
    expect(addButton.className).toContain("min-h-11");
    expect(addButton.className).toContain("min-w-11");
    fireEvent.click(screen.getByRole("button", { name: "Next steps" }));
    expect(onGo).toHaveBeenCalledWith(2);
  });

  it("a chip's menu has Move up and Move down, and no Move up on the first", () => {
    const onMove = vi.fn();
    render(<SectionChips {...props} onMove={onMove} />);
    fireEvent.click(screen.getByRole("button", { name: "Options for Quality" }));
    expect(screen.queryByRole("menuitem", { name: "Move up" })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    expect(onMove).toHaveBeenCalledWith(0, 1);
    fireEvent.click(screen.getByRole("button", { name: "Options for Untitled section" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move up" }));
    expect(onMove).toHaveBeenLastCalledWith(1, 0);
  });

  it("not editable: no chip menus, and no touch-action on the row a finger scrolls", () => {
    const { container } = render(<SectionChips {...props} editable={false} add={null} />);
    expect(screen.queryByRole("button", { name: /^Options for/ })).toBeNull();
    expect(container.innerHTML).not.toContain("touch-none");
    expect(container.innerHTML).not.toContain("touch-action");
  });

  it("each chip's menu button is TAP-sized on touch, in both directions", () => {
    render(<SectionChips {...props} />);
    const b = screen.getByRole("button", { name: "Options for Quality" });
    expect(b.className).toContain("[@media(hover:none)]:min-h-11");
    expect(b.className).toContain("[@media(hover:none)]:min-w-11");
  });
});
