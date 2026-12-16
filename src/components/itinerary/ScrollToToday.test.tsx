import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import ScrollToToday, { KEEP_PLACE_MS } from "./ScrollToToday";

function setup(navType: string | undefined) {
  const spy = vi.fn();
  Element.prototype.scrollIntoView = spy;
  vi.spyOn(performance, "getEntriesByType").mockReturnValue(
    (navType ? [{ type: navType }] : []) as unknown as PerformanceEntryList,
  );
  document.body.innerHTML = '<div data-day="2026-12-14"></div><div data-day="2026-12-15"></div>';
  return spy;
}

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

// Leaves the page part-way down (or at the top), `ago` ms before the next load.
function leaveAt(y: number, day = "2026-12-15", ago = 0) {
  const page = render(<ScrollToToday day={day} />);
  vi.spyOn(window, "scrollY", "get").mockReturnValue(y);
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() - ago);
  window.dispatchEvent(new Event("pagehide"));
  now.mockRestore();
  page.unmount();
}

describe("ScrollToToday", () => {
  it("scrolls the matching day card to the top, instantly", () => {
    const spy = setup("navigate");
    render(<ScrollToToday day="2026-12-15" />);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.contexts[0]).toBe(document.querySelector('[data-day="2026-12-15"]'));
    expect(spy).toHaveBeenCalledWith({ block: "start" });
  });
  it("does not scroll on back/forward", () => {
    const spy = setup("back_forward");
    render(<ScrollToToday day="2026-12-15" />);
    expect(spy).not.toHaveBeenCalled();
  });
  it("opens at today when the phone reloads the tab", () => {
    const spy = setup("reload");
    render(<ScrollToToday day="2026-12-15" />);
    expect(spy).toHaveBeenCalledTimes(1);
  });
  it("keeps the reader's place on a quick refresh part-way down", () => {
    const spy = setup("reload");
    leaveAt(900);
    spy.mockClear();
    render(<ScrollToToday day="2026-12-15" />);
    expect(spy).not.toHaveBeenCalled();
  });
  it.each([
    ["from the top of the page", () => leaveAt(0)],
    ["after a while", () => leaveAt(900, "2026-12-15", KEEP_PLACE_MS + 1000)],
    ["on a new day", () => leaveAt(900, "2026-12-14")],
  ])("opens at today on a refresh %s", (_when, leave) => {
    const spy = setup("reload");
    leave();
    spy.mockClear();
    render(<ScrollToToday day="2026-12-15" />);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.contexts[0]).toBe(document.querySelector('[data-day="2026-12-15"]'));
  });
  it("does nothing without a day or a matching card", () => {
    const spy = setup("navigate");
    render(<ScrollToToday day={null} />);
    render(<ScrollToToday day="2030-01-01" />);
    expect(spy).not.toHaveBeenCalled();
  });
});
