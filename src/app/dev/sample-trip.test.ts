import { describe, expect, it } from "vitest";
import { driveWarnings } from "@/lib/planner/chain";
import { isWalk } from "@/lib/trips/describe";
import { itemsOnDay, nightOnBoard } from "@/lib/trips/segments";
import { duringTrip, sampleOverseasTrip, sampleTrip, shiftTripDays } from "./sample-trip";

describe("shiftTripDays", () => {
  it("moves start, end and item days across a month and a year boundary", () => {
    const trip = sampleTrip();
    expect(trip.startDate).toBe("2027-07-06");
    const moved = shiftTripDays(trip, 200);
    expect(moved.startDate).toBe("2028-01-22");
    const offset = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / 86_400_000;
    expect(offset(moved.endDate, moved.startDate)).toBe(offset(trip.endDate, trip.startDate));
    moved.items.forEach((i, n) => expect(offset(i.day, trip.items[n].day)).toBe(200));
    expect(trip.startDate).toBe("2027-07-06");
  });
});

describe("duringTrip", () => {
  it("puts the second day on today", () => {
    const moved = duringTrip(sampleTrip(), "2026-12-04");
    expect(moved.startDate).toBe("2026-12-03");
  });
});

describe("sampleTrip", () => {
  it("has no polylines and unique ids", () => {
    const trip = sampleTrip();
    expect(trip.items.every((i) => i.polyline === null)).toBe(true);
    expect(new Set(trip.items.map((i) => i.id)).size).toBe(trip.items.length);
  });
});

describe("sampleTrip stops", () => {
  it("has a pickup, a stop and a drop-off once each, and one drive 30 min short", () => {
    const trip = sampleTrip();
    for (const kind of ["start", "stop", "finish"]) expect(trip.items.filter((i) => i.kind === kind)).toHaveLength(1);
    expect(trip.items.find((i) => i.kind === "start")).toMatchObject({ title: "Pick up · Hotel Guaxupé", day: "2027-07-07", startMin: 420 });
    expect(trip.items.find((i) => i.kind === "stop")).toMatchObject({ day: "2027-07-08" });
    expect(trip.items.find((i) => i.kind === "finish")).toMatchObject({ title: "Drop off · Guarulhos airport (GRU)", day: trip.endDate, startMin: 900 });
    expect([...driveWarnings(trip.items).values()]).toEqual(["30 min short"]);
  });
});

describe("sampleOverseasTrip", () => {
  it("has unique ids, no polylines and the SCTA week's dates", () => {
    const trip = sampleOverseasTrip();
    expect(trip).toMatchObject({ key: "SCTA-SEP27", startDate: "2026-09-14", endDate: "2026-09-17" });
    expect(trip.items.every((i) => i.polyline === null)).toBe(true);
    expect(new Set(trip.items.map((i) => i.id)).size).toBe(trip.items.length);
  });

  it("has an overnight flight that lands on Tuesday at 07:05", () => {
    const trip = sampleOverseasTrip();
    const flight = trip.items.find((i) => i.title === "Flight GRU → ZRH")!;
    expect(flight).toMatchObject({ day: "2026-09-14", endDay: "2026-09-15", startMin: 1300, endMin: 425, zone: "America/Sao_Paulo", toZone: "Europe/Zurich" });
    expect(nightOnBoard(trip.items, "2026-09-14")).toBe(flight);
    expect(itemsOnDay(trip.items, "2026-09-15").find((i) => i.piece === "last")).toMatchObject({ startMin: 0, endMin: 425 });
  });

  it("has two trains, a dinner event with its organiser, a walk and a second flight", () => {
    const { items } = sampleOverseasTrip();
    expect(items.filter((i) => i.kind === "train").map((i) => [i.startMin, i.endMin])).toEqual([[660, 720], [855, 915]]);
    expect(items.find((i) => i.kind === "event")).toMatchObject({ startMin: 1140, endMin: 1320, subtitle: "Swiss Coffee Trade Association" });
    expect(items.some(isWalk)).toBe(true);
    expect(items.find((i) => i.title === "Flight ZRH → CPH")).toMatchObject({ startMin: 550, endMin: 665, toZone: "Europe/Copenhagen" });
  });
});
