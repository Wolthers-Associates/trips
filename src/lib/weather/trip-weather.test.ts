import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./forecast", () => ({ forecastFor: vi.fn() }));
import { forecastFor } from "./forecast";
import { tripWeather, weatherPlaceFor } from "./trip-weather";
import type { DayWeather } from "./format";
import type { Place, PlanItem } from "@/lib/trips/types";

const forecastMock = vi.mocked(forecastFor);
const wx: DayWeather = { condition: "Sunny", kind: "sun", highC: 25, lowC: 15, rainPercent: 0 };
const place = (label: string, lat: number, lng: number): Place => ({ label, lat, lng });

function item(p: Partial<PlanItem> & { id: string; day: string; kind: PlanItem["kind"] }): PlanItem {
  return {
    groupId: "g1", startMin: null, endMin: null, title: p.id, subtitle: null, companyId: null, place: null,
    locationPrecision: null, status: null, statusNote: null, notes: null, distanceM: null, durationS: null,
    roadNames: [], polyline: null, isEstimate: false, sort: 0, hostContactId: null, hostName: null, hostRole: null,
    ...p,
  };
}

const guaxupe = place("Guaxupé", -21.3, -46.7);
const varginha = place("Varginha", -21.55, -45.43);
const hotel = place("Hotel", -21.4711, -46.7349);

beforeEach(() => forecastMock.mockReset());

describe("weatherPlaceFor", () => {
  const items = [
    item({ id: "a", day: "2026-12-10", kind: "visit", startMin: 540, place: guaxupe }),
    item({ id: "b", day: "2026-12-10", kind: "visit", startMin: 900, place: varginha }),
    item({ id: "c", day: "2026-12-11", kind: "visit", startMin: 540, place: guaxupe }),
    item({ id: "d", day: "2026-12-11", kind: "overnight", startMin: 1200, place: hotel }),
    item({ id: "e", day: "2026-12-12", kind: "drive" }),
  ];
  it("uses the overnight hotel, else the day's last town", () => {
    expect(weatherPlaceFor(items, "2026-12-11")).toEqual(hotel);
    expect(weatherPlaceFor(items, "2026-12-10")).toEqual(varginha);
    expect(weatherPlaceFor(items, "2026-12-12")).toBeNull();
  });
  it("on a tie in start time, the later item in the list wins", () => {
    const tie = [
      item({ id: "a", day: "2026-12-10", kind: "visit", startMin: 600, place: guaxupe }),
      item({ id: "b", day: "2026-12-10", kind: "visit", startMin: 600, place: varginha }),
    ];
    expect(weatherPlaceFor(tie, "2026-12-10")).toEqual(varginha);
  });
  it("an item with no start time counts as earliest (-1)", () => {
    const untimed = [
      item({ id: "a", day: "2026-12-10", kind: "visit", startMin: 0, place: guaxupe }),
      item({ id: "b", day: "2026-12-10", kind: "visit", startMin: null, place: varginha }),
    ];
    expect(weatherPlaceFor(untimed, "2026-12-10")).toEqual(guaxupe);
    expect(weatherPlaceFor([...untimed].reverse(), "2026-12-10")).toEqual(guaxupe);
    const alone = [item({ id: "c", day: "2026-12-10", kind: "visit", startMin: null, place: varginha })];
    expect(weatherPlaceFor(alone, "2026-12-10")).toEqual(varginha);
  });
});

describe("weatherPlaceFor after a flight", () => {
  it("forecasts the departure day of an overnight flight where it leaves from", () => {
    const cph = place("CPH", 55.6, 12.6);
    const flight = item({ id: "f", day: "2026-12-10", kind: "flight", startMin: 1320, endMin: 120, place: guaxupe, toPlace: cph, endDay: "2026-12-11" });
    expect(weatherPlaceFor([flight], "2026-12-10")).toEqual(guaxupe);
  });
  it("forecasts the day of landing where the flight landed", () => {
    const cph = place("CPH", 55.6, 12.6);
    const flight = item({ id: "f", day: "2026-12-10", kind: "flight", startMin: 1320, endMin: 120, place: guaxupe, toPlace: cph, endDay: "2026-12-11" });
    expect(weatherPlaceFor([flight], "2026-12-11")).toEqual(cph);
  });
});

const trip = (startDate: string, endDate: string, items: PlanItem[]) => ({
  startDate, endDate, items, groups: [{ id: "g1", name: "Main" }], startPlace: guaxupe,
});

describe("tripWeather", () => {
  it("only today and the next 9 days", async () => {
    const items = ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-19", "2026-12-20"].map((d) =>
      item({ id: d, day: d, kind: "visit", place: guaxupe }),
    );
    forecastMock.mockResolvedValue({
      "2026-12-08": wx, "2026-12-09": wx, "2026-12-10": wx, "2026-12-19": wx, "2026-12-20": wx,
    });
    const out = await tripWeather(trip("2026-12-08", "2026-12-25", items), new Date("2026-12-10T15:00:00Z"));
    expect(Object.keys(out).sort()).toEqual(["2026-12-10", "2026-12-19"]);
  });

  it("makes no call for a trip outside the window", async () => {
    const items = [item({ id: "x", day: "2027-03-01", kind: "visit", place: guaxupe })];
    const out = await tripWeather(trip("2027-03-01", "2027-03-05", items), new Date("2026-12-10T15:00:00Z"));
    expect(forecastMock).not.toHaveBeenCalled();
    expect(out).toEqual({});
  });

  it("makes no call for a trip with no groups", async () => {
    const out = await tripWeather({ ...trip("2026-12-10", "2026-12-12", []), groups: [] }, new Date("2026-12-10T15:00:00Z"));
    expect(forecastMock).not.toHaveBeenCalled();
    expect(out).toEqual({});
  });

  it("makes one call per rounded place", async () => {
    const items = [
      item({ id: "a", day: "2026-12-10", kind: "visit", place: place("A", -21.4711, -46.7349) }),
      item({ id: "b", day: "2026-12-11", kind: "visit", place: place("B", -21.4744, -46.7302) }),
    ];
    forecastMock.mockResolvedValue({ "2026-12-10": wx, "2026-12-11": wx });
    const out = await tripWeather(trip("2026-12-10", "2026-12-11", items), new Date("2026-12-10T15:00:00Z"));
    expect(forecastMock).toHaveBeenCalledTimes(1);
    expect(Object.keys(out)).toEqual(["2026-12-10", "2026-12-11"]);
  });

  it("starts the window on the trip's local date when UTC is already the next day", async () => {
    const days = ["2026-12-13", "2026-12-14"];
    const items = days.map((d) => item({ id: d, day: d, kind: "visit", place: guaxupe }));
    forecastMock.mockResolvedValue({ "2026-12-13": wx, "2026-12-14": wx });
    const out = await tripWeather(trip("2026-12-13", "2026-12-14", items), new Date("2026-12-14T01:30:00Z"));
    expect(Object.keys(out).sort()).toEqual(["2026-12-13", "2026-12-14"]);
    expect(forecastMock).toHaveBeenCalledWith(guaxupe, "2026-12-13");
  });
});
