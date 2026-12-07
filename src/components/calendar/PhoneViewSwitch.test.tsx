import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import PhoneViewSwitch, { flipScrollTop } from "./PhoneViewSwitch";

describe("flipScrollTop", () => {
  it("brings the new view's top up under the pinned rows when the page is past it", () => {
    // The views start 30px above the screen's top; 84px are pinned.
    expect(flipScrollTop(-30, 900, 84)).toBe(786);
  });

  it("leaves the page where it is when the views' top is still under the pinned rows", () => {
    expect(flipScrollTop(300, 100, 84)).toBeNull();
  });
});

describe("PhoneViewSwitch", () => {
  it("is for phones only, pinned under the trip's name", () => {
    const { container } = render(<PhoneViewSwitch view="calendar" onChange={() => {}} ticked={0} />);
    const row = container.querySelector<HTMLElement>("[data-view-switch]")!;
    expect(row).toHaveClass("hidden", "max-[600px]:flex", "sticky", "top-[var(--pin-switch-top,0px)]", "h-10");
  });

  it("says which view is on and asks for the other", () => {
    const onChange = vi.fn();
    render(<PhoneViewSwitch view="calendar" onChange={onChange} ticked={0} />);
    expect(screen.getByRole("button", { name: "Calendar" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Suppliers" }));
    expect(onChange).toHaveBeenCalledWith("suppliers");
  });

  it("shows no badge while nothing is ticked", () => {
    render(<PhoneViewSwitch view="suppliers" onChange={() => {}} ticked={0} />);
    expect(screen.getByRole("button", { name: "Suppliers" })).toHaveAttribute("aria-pressed", "true");
    render(<PhoneViewSwitch view="suppliers" onChange={() => {}} ticked={3} />);
    expect(screen.getByRole("button", { name: "Suppliers 3 ticked" })).toBeInTheDocument();
  });
});
