import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { Section } from "@/lib/notes/sections";
import SectionList from "./SectionList";

const sections: Section[] = [
  { title: "Quality", from: 0, to: 2 },
  { title: "", from: 2, to: 4 },
  { title: "Next steps", from: 4, to: 6 },
];
const add = <button type="button">Add section</button>;
const props = { sections, current: 1, surface: "calendar" as const, editable: true, onGo: vi.fn(), onMove: vi.fn(), add };
const row = (name: string) => screen.getByRole("button", { name }).closest("li") as HTMLElement;

describe("SectionList", () => {
  it("shows one button per section, marks the current one, and Move down calls onMove(i, i + 1)", () => {
    const onMove = vi.fn();
    const onGo = vi.fn();
    render(<SectionList {...props} onMove={onMove} onGo={onGo} />);
    expect(screen.getByRole("heading", { name: "Sections" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quality" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Untitled section" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Quality" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("button", { name: "Add section" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next steps" }));
    expect(onGo).toHaveBeenCalledWith(2);
    fireEvent.click(within(row("Quality")).getByRole("button", { name: "Section options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    expect(onMove).toHaveBeenCalledWith(0, 1);
  });

  it("the first section has no Move up and the last no Move down", () => {
    render(<SectionList {...props} />);
    fireEvent.click(within(row("Quality")).getByRole("button", { name: "Section options" }));
    expect(screen.queryByRole("menuitem", { name: "Move up" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Move down" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Move down" }), { key: "Escape" });
    fireEvent.click(within(row("Next steps")).getByRole("button", { name: "Section options" }));
    expect(screen.getByRole("menuitem", { name: "Move up" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Move down" })).toBeNull();
  });

  it("moves from the keyboard with Alt and the arrow keys, not past the ends", () => {
    const onMove = vi.fn();
    render(<SectionList {...props} onMove={onMove} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Untitled section" }), { key: "ArrowUp", altKey: true });
    expect(onMove).toHaveBeenCalledWith(1, 0);
    fireEvent.keyDown(screen.getByRole("button", { name: "Quality" }), { key: "ArrowUp", altKey: true });
    fireEvent.keyDown(screen.getByRole("button", { name: "Next steps" }), { key: "ArrowDown", altKey: true });
    expect(onMove).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("button", { name: "Quality" }), { key: "ArrowDown" });
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("has a drag handle on each section when editable", () => {
    render(<SectionList {...props} />);
    expect(screen.getAllByRole("button", { name: /^Drag / })).toHaveLength(3);
  });

  it("not editable: no handles and no menus, but they still jump", () => {
    const onGo = vi.fn();
    render(<SectionList {...props} editable={false} add={null} onGo={onGo} />);
    expect(screen.queryByRole("button", { name: /^Drag / })).toBeNull();
    expect(screen.queryByRole("button", { name: "Section options" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: "Quality" }), { key: "ArrowDown", altKey: true });
    expect(props.onMove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Quality" }));
    expect(onGo).toHaveBeenCalledWith(0);
  });

  it("hides the drag handle on touch screens and draws the drop line in the tone's colour", () => {
    const { container } = render(<SectionList {...props} />);
    for (const handle of screen.getAllByRole("button", { name: /^Drag / })) expect(handle.className).toContain("[@media(hover:none)]:hidden");
    expect(container.innerHTML).not.toContain("bg-brand");
  });
});
