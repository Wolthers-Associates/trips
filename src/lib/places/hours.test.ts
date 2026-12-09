import { describe, expect, it } from "vitest";
import { closedNote, openAt, parsePeriods, weekdayOf, type Period } from "./hours";

const p = (day: number, open: string, close: string, closeDay = day): Period => {
  const [oh, om] = open.split(":").map(Number);
  const [ch, cm] = close.split(":").map(Number);
  return { open: { day, hour: oh, minute: om }, close: { day: closeDay, hour: ch, minute: cm } };
};
// Tuesday to Saturday, lunch 11:30–15:00 and dinner 18:30–23:00; Sunday lunch only; shut Mondays.
const restaurant = [
  ...[2, 3, 4, 5, 6].flatMap((d) => [p(d, "11:30", "15:00"), p(d, "18:30", "23:00")]),
  p(0, "11:30", "16:00"),
];

describe("opening hours", () => {
  it("knows when a place is usually open", () => {
    expect(openAt(restaurant, 2, 12 * 60)).toBe(true);
    expect(openAt(restaurant, 2, 19 * 60)).toBe(true);
    expect(openAt(restaurant, 2, 17 * 60)).toBe(false);
    expect(openAt(restaurant, 1, 12 * 60)).toBe(false);
    expect(openAt(restaurant, 0, 19 * 60)).toBe(false);
    expect(openAt(null, 0, 19 * 60)).toBeNull();
    expect(openAt([], 0, 19 * 60)).toBeNull();
  });

  it("follows a night past midnight, and Saturday into Sunday", () => {
    const bar = [p(5, "18:00", "02:00", 6), p(6, "20:00", "03:00", 0)];
    expect(openAt(bar, 6, 60)).toBe(true);
    expect(openAt(bar, 0, 2 * 60)).toBe(true);
    expect(openAt(bar, 0, 4 * 60)).toBe(false);
  });

  it("takes a period with no close as open around the clock", () => {
    expect(openAt([{ open: { day: 0, hour: 0, minute: 0 } }], 3, 200)).toBe(true);
  });

  it("says why it's closed", () => {
    expect(closedNote(restaurant, 1, 19 * 60)).toBe("Closed Mondays");
    expect(closedNote(restaurant, 0, 18 * 60 + 15)).toBe("Closed at 18:15 on Sundays");
    expect(closedNote(restaurant, 2, 19 * 60)).toBeNull();
    expect(closedNote(undefined, 2, 19 * 60)).toBeNull();
  });

  it("reads the weekday and Google's periods", () => {
    expect(weekdayOf("2026-12-13")).toBe(0);
    expect(weekdayOf("2026-12-18")).toBe(5);
    expect(parsePeriods({ periods: [{ open: { day: 1, hour: 9, minute: 0 }, close: { day: 1, hour: 17, minute: 0 } }, { open: { day: 2 } }] })).toEqual([
      { open: { day: 1, hour: 9, minute: 0 }, close: { day: 1, hour: 17, minute: 0 } },
    ]);
    expect(parsePeriods(undefined)).toBeNull();
  });
});
