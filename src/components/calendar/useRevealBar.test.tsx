import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { useRevealBar } from "./useRevealBar";

function Page() {
  const ref = useRef<HTMLDivElement>(null);
  useRevealBar(ref);
  return (
    <div data-pins="">
      <div ref={ref}>
        <div data-trip-controls="" />
      </div>
    </div>
  );
}
const to = (y: number) => {
  Object.defineProperty(window, "scrollY", { value: y, configurable: true });
  fireEvent.scroll(window);
};
const shown = () => document.querySelector("[data-pins]")!.hasAttribute("data-bar");

describe("the header's buttons on a phone", () => {
  beforeEach(() => {
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(5000);
    to(0);
    render(<Page />);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    to(0);
  });

  it("come back when a finger scrolls up, and go again on the way down", () => {
    fireEvent.touchStart(window);
    fireEvent.touchMove(window);
    to(900);
    expect(shown()).toBe(false);
    to(890);
    expect(shown()).toBe(false);
    to(870);
    expect(shown()).toBe(true);
    to(700);
    to(705);
    expect(shown()).toBe(true);
    to(720);
    expect(shown()).toBe(false);
  });

  it("stay away when the calendar scrolls itself, as after a tap on a day", () => {
    to(900);
    fireEvent.touchStart(window);
    to(300);
    expect(shown()).toBe(false);
  });

  it("stay away at the bounce at the bottom of the page", () => {
    fireEvent.touchMove(window);
    const bottom = 5000 - window.innerHeight;
    to(bottom + 80);
    to(bottom);
    expect(shown()).toBe(false);
  });
});
