import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SECTION_KINDS } from "@/lib/notes/section-kinds";
import AddSectionMenu from "./AddSectionMenu";

const open = () => fireEvent.click(screen.getByRole("button", { name: "Add section" }));
const labels = () => screen.getAllByRole("menuitem").map((i) => i.textContent);

describe("AddSectionMenu", () => {
  it("lists the kinds, and hides Crop estimate from clients", () => {
    const { unmount } = render(<AddSectionMenu surface="calendar" staff={false} onAdd={vi.fn()} />);
    open();
    expect(labels()).toEqual(["Blank section", "Action items", "Cupping notes", "SWOT"]);
    unmount();
    render(<AddSectionMenu surface="calendar" staff onAdd={vi.fn()} />);
    open();
    expect(labels()).toEqual(SECTION_KINDS.map((k) => k.label));
    expect(labels()).toContain("Crop estimate");
  });

  it("calls onAdd with the kind picked and closes", () => {
    const onAdd = vi.fn();
    render(<AddSectionMenu surface="trip" staff={false} onAdd={onAdd} />);
    open();
    fireEvent.click(screen.getByRole("menuitem", { name: "Action items" }));
    expect(onAdd).toHaveBeenCalledWith(SECTION_KINDS.find((k) => k.id === "actions"));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("the compact button is a plus with a 44 px target; disabled opens nothing", () => {
    const { rerender } = render(<AddSectionMenu surface="calendar" staff={false} onAdd={vi.fn()} compact />);
    const button = screen.getByRole("button", { name: "Add section" });
    expect(button).toHaveTextContent("+");
    expect(button.className).toContain("min-h-11");
    expect(button.className).toContain("min-w-11");
    rerender(<AddSectionMenu surface="calendar" staff={false} onAdd={vi.fn()} compact disabled />);
    expect(screen.getByRole("button", { name: "Add section" })).toBeDisabled();
  });
});
