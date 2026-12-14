import { describe, expect, it } from "vitest";
import { isDay, isMeetingAnchor, meetingAnchor, parseAnchor } from "./anchor";

const TRIP = "5b0c7e1e-2a7c-4c1e-9f1a-1c2d3e4f5a6b";

describe("note anchors", () => {
  it("a day's meeting notes on a trip", () => {
    const a = meetingAnchor(TRIP, "2026-12-14");
    expect(a).toBe(`meeting:${TRIP}:2026-12-14`);
    expect(isMeetingAnchor(a)).toBe(true);
    expect(parseAnchor(a)).toEqual({
      kind: "meeting",
      tripId: TRIP,
      day: "2026-12-14",
    });
    expect(parseAnchor(a.toUpperCase().replace("MEETING", "meeting"))).toEqual({
      kind: "meeting",
      tripId: TRIP,
      day: "2026-12-14",
    });
  });

  it("anything else is a visit's id, as before meeting notes", () => {
    expect(parseAnchor("i1")).toEqual({ kind: "visit", itemId: "i1" });
    expect(parseAnchor(TRIP)).toEqual({ kind: "visit", itemId: TRIP });
    expect(isMeetingAnchor(TRIP)).toBe(false);
  });

  it("refuses a meeting anchor with no real trip id or day, and what isn't an anchor at all", () => {
    for (const bad of [
      `meeting:${TRIP}:2026-02-30`,
      `meeting:${TRIP}:14-12-2026`,
      "meeting:t1:2026-12-14",
      `meeting:${TRIP}`,
      "",
      "x".repeat(101),
      42,
      null,
    ]) {
      expect(parseAnchor(bad)).toBeNull();
    }
  });

  it("isDay takes real calendar days only", () => {
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2027-02-29")).toBe(false);
    expect(isDay("2027-13-01")).toBe(false);
  });
});
