import { describe, expect, it } from "vitest";
import { johJohTrip } from "@/test/trip-fixture";
import { buildDayIcs } from "./ics";

describe("buildDayIcs", () => {
  it("writes one floating-time event per timed item of the day", () => {
    const ics = buildDayIcs(johJohTrip(), "2027-07-06");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART:20270706T140000");
    expect(ics).toContain("DTEND:20270706T163000");
    expect(ics).toContain("SUMMARY:Cooxupé");
    expect(ics).toContain("SUMMARY:Depart Santos (Imigrantes\\, Bandeirantes\\, Anhanguera)");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics).not.toContain("Overnight");
  });
});
