import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import TripHeader from "./TripHeader";

describe("TripHeader", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the slim bar once the header has scrolled out above, hides it back at the top, and disconnects on unmount", () => {
    let fire: (e: Partial<IntersectionObserverEntry>) => void = () => {};
    const disconnect = vi.fn();
    class FakeObserver {
      constructor(cb: (entries: IntersectionObserverEntry[]) => void) {
        fire = (e) => cb([e as IntersectionObserverEntry]);
      }
      observe() {}
      disconnect = disconnect;
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    const { unmount } = render(<TripHeader title="Brazil coffee trip" dates="13 Dec - 18 Dec" account={null} theme="auto" />);
    const slim = screen.getByTestId("slim-bar");
    act(() => fire({ isIntersecting: false, boundingClientRect: { top: -20 } as DOMRectReadOnly }));
    expect(slim).toHaveAttribute("aria-hidden", "false");
    expect(slim).not.toHaveClass("invisible");
    act(() => fire({ isIntersecting: true, boundingClientRect: { top: 10 } as DOMRectReadOnly }));
    expect(slim).toHaveAttribute("aria-hidden", "true");
    expect(slim).toHaveClass("invisible");
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it("stacks the full header above the day headers, and places the account panel at the control's edge", () => {
    const { container } = render(<TripHeader title="t" dates="d" account={{ name: "Daniel Wolthers", audience: "staff" }} theme="auto" />);
    expect(container.querySelector("header")).toHaveClass("relative", "z-50");
    fireEvent.click(screen.getByRole("button", { name: /Daniel/ }));
    expect(screen.getByRole("dialog", { name: "Account" })).toHaveClass("right-2", "md:right-4");
  });

  it("has the logo, and the slim bar hidden until the header scrolls away", () => {
    render(<TripHeader title="Brazil coffee trip" dates="13 Dec - 18 Dec" account={null} theme="auto" />);
    const logo = screen.getByAltText("Wolthers & Associates");
    expect(logo).toBeInTheDocument();
    expect(logo.className).toContain("h-[26px]");
    expect(logo.className).toContain("max-[389px]:h-5");
    expect(logo.className).toContain("md:h-[30px]");
    const slim = screen.getByTestId("slim-bar");
    expect(slim).toHaveAttribute("aria-hidden", "true");
    expect(slim).toHaveClass("invisible", "fixed", "h-11", "z-40");
    expect(screen.getByRole("button", { name: "Light" })).toBeInTheDocument();
  });

  it("uses only theme tokens for colour", () => {
    const src = readFileSync(path.join(__dirname, "TripHeader.tsx"), "utf8");
    expect(src.match(/#[0-9a-fA-F]{3,8}\b/)).toBeNull();
    expect(src.match(/\b(?:bg|text|border|ring|divide|fill|stroke|shadow)-(?:gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black)\b/)).toBeNull();
  });
});
