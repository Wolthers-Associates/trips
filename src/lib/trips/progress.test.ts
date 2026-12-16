import { describe, expect, it } from "vitest";
import { item, johJohTrip } from "@/test/trip-fixture";
import { itemInstants } from "./feed";
import { mapProgress, pathLeft } from "./progress";

const at = (lat: number, lng: number, label: string) => ({ label, lat, lng, town: null, placeId: null }) as never;
const [airport, farm, hotel, far] = [at(-23.4, -46.4, "GRU"), at(-21.5, -45.4, "Farm"), at(-20, -45, "Hotel"), at(-18.9, -48.2, "UDI")];
const SP = "America/Sao_Paulo";
const day = "2027-07-06";
const items = [
  item({ id: "start", kind: "start", day, startMin: 540, endMin: 555, title: "Pick up", place: airport, zone: SP }),
  item({ id: "d1", kind: "drive", day, startMin: 555, endMin: 675, title: "Drive", polyline: "one" }),
  item({ id: "v", kind: "visit", day, startMin: 675, endMin: 780, title: "Farm", place: farm, zone: SP }),
  item({ id: "l", kind: "meal", day, startMin: 780, endMin: 840, title: "Lunch at the farm", place: farm, zone: SP }),
  item({ id: "d2", kind: "drive", day, startMin: 840, endMin: 900, title: "Drive", polyline: "two" }),
  item({ id: "n", kind: "overnight", day, title: "Overnight · Hotel", place: hotel, zone: SP }),
  item({ id: "f", kind: "flight", day: "2027-07-07", startMin: 600, endMin: 660, title: "LA 1", place: hotel, toPlace: far, zone: SP, toZone: SP }),
];
const instants = itemInstants(johJohTrip({ items }));
const when = (d: string, t: string) => mapProgress(items, instants, Date.parse(`2027-07-${d}T${t}:00-03:00`));

describe("mapProgress", () => {
  it("is null before the trip and after it: the map shows all of it", () => {
    expect(when("06", "08:00")).toBeNull();
    expect(when("07", "11:00")).toBeNull();
  });

  it("on the road, the next stop is where the drive goes, and only the road left is drawn", () => {
    const p = when("06", "10:15")!;
    expect(p.here).toBeNull();
    expect(p.from?.title).toBe("Pick up");
    expect(p.next?.title).toBe("Farm");
    expect(p.nextLines).toEqual([{ polyline: "one", done: 0.5 }]);
    expect(p.laterLines).toHaveLength(2);
  });

  it("at a stop, the next one is the next other place: lunch at the same farm isn't", () => {
    const p = when("06", "12:00")!;
    expect(p.here?.title).toBe("Farm");
    expect(p.next?.title).toBe("Hotel");
    expect(p.nextLines).toEqual([{ polyline: "two", done: 0 }]);
    expect(p.later.map((s) => s.title)).toEqual(["UDI"]);
  });

  it("counts a visit a few hundred metres on as the next stop", () => {
    const near = [items[2], item({ id: "c", kind: "visit", day, startMin: 780, endMin: 840, title: "Co-op", place: at(-21.5019, -45.4026, "Co-op"), zone: SP })];
    const p = mapProgress(near, itemInstants(johJohTrip({ items: near })), Date.parse("2027-07-06T12:00:00-03:00"))!;
    expect(p.next?.title).toBe("Co-op");
  });

  it("in the air, the next stop is where it lands", () => {
    const p = when("07", "10:30")!;
    expect(p.next?.title).toBe("UDI");
    expect(p.nextLines).toEqual([{ hop: { from: hotel, to: far }, done: 0.5 }]);
    expect(p.laterLines).toEqual([]);
  });
});

describe("pathLeft", () => {
  const path = [{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }, { lat: 0, lng: 2 }];
  it("starts at the point reached", () => {
    expect(pathLeft(path, 0)).toEqual(path);
    const left = pathLeft(path, 0.75);
    expect(left).toHaveLength(2);
    expect(left[0].lng).toBeCloseTo(1.5);
    expect(pathLeft(path, 1)).toEqual([path[2]]);
  });
});
