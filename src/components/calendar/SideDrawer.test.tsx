import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SideDrawer, { useDrawerFolded } from "./SideDrawer";

function Harness() {
  const [folded, setFolded] = useDrawerFolded();
  return (
    <SideDrawer folded={folded} onFold={setFolded} back={null}>
      <p>Inside</p>
    </SideDrawer>
  );
}

describe("SideDrawer", () => {
  beforeEach(() => localStorage.clear());

  it("folds and remembers it", () => {
    const first = render(<Harness />);
    const handle = screen.getByRole("button", { name: "Fold the side panel" });
    expect(handle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(handle);
    expect(screen.getByRole("button", { name: "Open the side panel" })).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem("trips.calendar.drawer")).toBe("folded");
    expect(screen.getByText("Inside")).toBeInTheDocument();
    first.unmount();
    render(<Harness />);
    expect(screen.getByRole("button", { name: "Open the side panel" })).toHaveAttribute("aria-expanded", "false");
  });

  it("shows ← Suppliers only in another view", () => {
    const back = vi.fn();
    const { rerender } = render(<SideDrawer folded={false} onFold={() => {}} back={null}>x</SideDrawer>);
    expect(screen.queryByRole("button", { name: "← Suppliers" })).toBeNull();
    rerender(<SideDrawer folded={false} onFold={() => {}} back={back}>x</SideDrawer>);
    fireEvent.click(screen.getByRole("button", { name: "← Suppliers" }));
    expect(back).toHaveBeenCalled();
  });
});
