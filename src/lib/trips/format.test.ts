import { afterEach, describe, expect, it } from "vitest";
import { dateRangeParts, formatClock, formatDateRange, formatDayHeading, formatDayDate, formatDuration, formatKm, formatShortDate, skippedDaysNote, formatShortWhen, formatStayDays, formatWeekdayDay, formatWhen, tripDays } from "./format";

const originalTz = process.env.TZ;

describe("format", () => {
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it("formats drive durations like the overview email", () => {
    expect(formatDuration(330)).toBe("5h 30");
    expect(formatDuration(165)).toBe("2h 45");
    expect(formatDuration(120)).toBe("2h");
    expect(formatDuration(40)).toBe("40 min");
  });

  it("formats distances in whole km with thousands separators", () => {
    expect(formatKm(440_400)).toBe("440 km");
    expect(formatKm(1_050_000)).toBe("1,050 km");
  });

  it("formats days and clock times", () => {
    expect(formatDayHeading("2027-07-06", 0)).toBe("Day 1 · Tue 6 Jul");
    expect(formatShortDate("2027-07-09")).toBe("Fri 9 Jul");
    expect(formatClock(450)).toBe("07:30");
    expect(tripDays("2027-07-06", "2027-07-09")).toEqual(["2027-07-06", "2027-07-07", "2027-07-08", "2027-07-09"]);
  });

  it("formats a trip's date range, with the year once", () => {
    expect(formatDateRange("2026-12-01", "2026-12-05")).toBe("1 – 5 Dec 2026");
    expect(formatDateRange("2026-11-28", "2026-12-02")).toBe("28 Nov – 2 Dec 2026");
    expect(formatDateRange("2026-12-28", "2027-01-03")).toBe("28 Dec 2026 – 3 Jan 2027");
    expect(formatDateRange("2026-12-04", "2026-12-04")).toBe("4 Dec 2026");
  });

  it("gives a date range's ends with their weekdays apart, for the trip card", () => {
    expect(dateRangeParts("2026-12-13", "2026-12-19")).toEqual([{ weekday: "Sun", date: "13" }, { weekday: "Sat", date: "19 Dec 2026" }]);
    expect(dateRangeParts("2026-11-28", "2026-12-02")).toEqual([{ weekday: "Sat", date: "28 Nov" }, { weekday: "Wed", date: "2 Dec 2026" }]);
    expect(dateRangeParts("2026-12-28", "2027-01-03")).toEqual([{ weekday: "Mon", date: "28 Dec 2026" }, { weekday: "Sun", date: "3 Jan 2027" }]);
    expect(dateRangeParts("2026-12-04", "2026-12-04")).toEqual([{ weekday: "Fri", date: "4 Dec 2026" }]);
  });

  it("formats a date range without the year for the table", () => {
    expect(formatDateRange("2026-12-01", "2026-12-05", false)).toBe("1 – 5 Dec");
    expect(formatDateRange("2026-12-28", "2027-01-03", false)).toBe("28 Dec – 3 Jan");
  });

  it("never shifts the day with the server timezone", () => {
    process.env.TZ = "America/Sao_Paulo";
    expect(formatShortDate("2027-07-06")).toBe("Tue 6 Jul");
    process.env.TZ = "UTC";
    expect(formatShortDate("2027-07-06")).toBe("Tue 6 Jul");
    process.env.TZ = "Asia/Tokyo";
    expect(tripDays("2027-07-06", "2027-07-07")).toEqual(["2027-07-06", "2027-07-07"]);
  });
});

describe("formatWhen", () => {
  it("gives the day and the hours", () => {
    expect(formatWhen("2026-12-14", 540, 660)).toBe("Mon, 14 Dec · 09:00–11:00");
  });
  it("gives the start alone when there is no end, and the day alone when there is no time", () => {
    expect(formatWhen("2026-12-14", 545, null)).toBe("Mon, 14 Dec · 09:05");
    expect(formatWhen("2026-12-14", null, null)).toBe("Mon, 14 Dec");
  });
});

describe("formatShortWhen", () => {
  it("gives the short day and the hours, as the note screen shows a visit", () => {
    expect(formatShortWhen("2027-07-06", 840, 990)).toBe("Tue 6 Jul · 14:00–16:30");
  });
  it("gives the start alone when there is no end, and the day alone when there is no time", () => {
    expect(formatShortWhen("2027-07-06", 545, null)).toBe("Tue 6 Jul · 09:05");
    expect(formatShortWhen("2027-07-06", null, null)).toBe("Tue 6 Jul");
  });
});

describe("formatDayDate", () => {
  it("reads like Mon, 14 Dec", () => {
    expect(formatDayDate("2026-12-14")).toBe("Mon, 14 Dec");
  });
});

describe("formatStayDays", () => {
  it("gives the weekday and day a stop starts, as a trip card's route shows it", () => {
    expect(formatWeekdayDay("2026-12-13")).toBe("Sun 13");
    expect(formatStayDays(["2026-12-13"])).toBe("Sun 13");
    expect(formatStayDays(["2026-12-15", "2026-12-14"])).toBe("Mon 14");
  });
  it("starts again for a town slept in twice, and across a month's end", () => {
    expect(formatStayDays(["2026-12-13", "2026-12-18"])).toBe("Sun 13 · Fri 18");
    expect(formatStayDays(["2026-11-30", "2026-12-01"])).toBe("Mon 30");
  });
});

describe("skippedDaysNote", () => {
  it("words one, two and three days", () => {
    expect(skippedDaysNote(["2027-07-06"])).toBe("Tue 6 Jul has a flight or event, so Plan route left it as it is");
    expect(skippedDaysNote(["2027-07-06", "2027-07-09"])).toBe("Tue 6 Jul and Fri 9 Jul have a flight or event, so Plan route left them as they are");
    expect(skippedDaysNote(["2027-07-06", "2027-07-07", "2027-07-09"])).toBe("Tue 6 Jul, Wed 7 Jul and Fri 9 Jul have a flight or event, so Plan route left them as they are");
  });
});
