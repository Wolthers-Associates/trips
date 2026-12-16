import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { item, johJohTrip } from "@/test/trip-fixture";
import { clockIn } from "./usePhone";
import WeekGrid, { addAt } from "./WeekGrid";

// 600px and under: the strip of days, and one day, two days or a list under it.
const SP = "America/Sao_Paulo";
const scrolled = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-07-07T13:20:00Z")); // Wed 7 Jul, 10:20 in São Paulo
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(max-width: 600px)", addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  // Newer browsers answer scrollIntoView with a promise, which an effect must not hand back to React.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled(this.getAttribute("data-list-day"));
    return Promise.resolve();
  } as never;
  Element.prototype.scrollTo = vi.fn() as never;
  localStorage.clear();
  scrolled.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const strip = () => document.querySelector<HTMLElement>("[data-phone-strip]")!;
const shown = () => within(strip()).getAllByRole("button").filter((b) => b.getAttribute("aria-current") === "date").map((b) => b.getAttribute("aria-label"));
function pick(view: string) {
  fireEvent.click(screen.getByRole("button", { name: /^View:/ }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: view }));
}

describe("the calendar on a phone", () => {
  it("opens at today, two days across, with a line at the time it is", () => {
    const { container } = render(<WeekGrid trip={johJohTrip()} timeZone={SP} />);
    expect(shown()).toEqual(["Go to Wed 7 Jul, today", "Go to Thu 8 Jul"]);
    expect(container.querySelector("[data-now-time]")).toHaveTextContent("10:20");
    expect(container.querySelector('[data-day-column="2027-07-07"] [data-now-line]')).not.toBeNull();
    expect(window.scrollTo).toHaveBeenCalled();
  });

  it("opens at the first day, with no line, when the trip isn't on", () => {
    vi.setSystemTime(new Date("2027-05-01T12:00:00Z"));
    const { container } = render(<WeekGrid trip={johJohTrip()} timeZone={SP} />);
    expect(shown()[0]).toBe("Go to Tue 6 Jul");
    expect(container.querySelector("[data-now-line]")).toBeNull();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("goes to a tapped day; the last one shows beside the day before it", () => {
    render(<WeekGrid trip={johJohTrip()} timeZone={SP} />);
    fireEvent.click(screen.getByRole("button", { name: "Go to Fri 9 Jul" }));
    expect(shown()).toEqual(["Go to Thu 8 Jul", "Go to Fri 9 Jul"]);
  });

  it("switches the view, keeps the day, and remembers the view", () => {
    const first = render(<WeekGrid trip={johJohTrip()} timeZone={SP} />);
    pick("Single day");
    expect(shown()).toEqual(["Go to Wed 7 Jul, today"]);
    pick("List");
    expect(scrolled).toHaveBeenLastCalledWith("2027-07-07");
    first.unmount();
    render(<WeekGrid trip={johJohTrip()} timeZone={SP} />);
    expect(screen.getByRole("button", { name: "View: List" })).toBeInTheDocument();
  });

  it("lists each day in time order, the hotel last, and opens a tapped row", () => {
    const open = vi.fn();
    const trip = johJohTrip();
    render(<WeekGrid trip={trip} timeZone={SP} onOpenItem={open} />);
    pick("List");
    const day = screen.getByRole("region", { name: "Tue 6 Jul" });
    const rows = within(day).getAllByRole("button");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Depart Santos"),
      expect.stringContaining("Lunch · Restaurante Fazenda"),
      expect.stringContaining("Cooxupé"),
      expect.stringContaining("Hotel Guaxupé"),
    ]);
    fireEvent.click(rows[2]);
    expect(open.mock.calls[0][0]).toMatchObject({ title: "Cooxupé" });
    expect(within(screen.getByRole("region", { name: "Fri 9 Jul" })).getByText("Nothing planned")).toBeInTheDocument();
  });

  it("is only to look at for a visitor: no + and no rows to tap", () => {
    render(<WeekGrid trip={johJohTrip()} timeZone={SP} />);
    pick("List");
    expect(screen.queryByRole("button", { name: /^Add to/ })).toBeNull();
    expect(within(screen.getByRole("region", { name: "Tue 6 Jul" })).queryByRole("button")).toBeNull();
  });

  it("adds to the day on screen", () => {
    const add = vi.fn();
    render(<WeekGrid trip={johJohTrip()} timeZone={SP} onAdd={add} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to Wed 7 Jul" }));
    expect(add).toHaveBeenCalledWith("2027-07-07", 660, expect.anything());
  });
});

describe("addAt", () => {
  const items = [item({ day: "2027-07-06", kind: "visit", startMin: 840, endMin: 985 }), item({ day: "2027-07-06", kind: "overnight" })];
  it("is the next full hour today, after the last block on another day, and 09:00 on an empty one", () => {
    expect(addAt(items, "2027-07-06", { day: "2027-07-06", min: 620 })).toBe(660);
    expect(addAt(items, "2027-07-06", null)).toBe(990);
    expect(addAt(items, "2027-07-07", null)).toBe(540);
  });
});

it("reads the clock where the trip is", () => {
  expect(clockIn("Europe/Zurich", new Date("2027-07-06T22:30:00Z"))).toEqual({ day: "2027-07-07", min: 30 });
});
