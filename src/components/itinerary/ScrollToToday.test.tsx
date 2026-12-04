import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import ScrollToToday from "./ScrollToToday";

function setup(navType: string | undefined) {
  const spy = vi.fn();
  Element.prototype.scrollIntoView = spy;
  vi.spyOn(performance, "getEntriesByType").mockReturnValue(
    (navType ? [{ type: navType }] : []) as unknown as PerformanceEntryList,
  );
  document.body.innerHTML = '<div data-day="2026-12-14"></div><div data-day="2026-12-15"></div>';
  return spy;
}

afterEach(() => vi.restoreAllMocks());

describe("ScrollToToday", () => {
  it("scrolls the matching day card to the top, instantly", () => {
    const spy = setup("navigate");
    render(<ScrollToToday day="2026-12-15" />);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.contexts[0]).toBe(document.querySelector('[data-day="2026-12-15"]'));
    expect(spy).toHaveBeenCalledWith({ block: "start" });
  });
  it("does not scroll on reload or back/forward", () => {
    for (const t of ["reload", "back_forward"]) {
      const spy = setup(t);
      render(<ScrollToToday day="2026-12-15" />);
      expect(spy).not.toHaveBeenCalled();
    }
  });
  it("does nothing without a day or a matching card", () => {
    const spy = setup("navigate");
    render(<ScrollToToday day={null} />);
    render(<ScrollToToday day="2030-01-01" />);
    expect(spy).not.toHaveBeenCalled();
  });
});
