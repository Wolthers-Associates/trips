import { describe, expect, it } from "vitest";
import type { Place, PlanItem } from "@/lib/trips/types";
import { planFrame } from "./anchors";

const tivoli: Place = { label: "Tivoli", lat: -22.9, lng: -47.0 };
const gru: Place = { label: "GRU", lat: -23.4, lng: -46.5 };
const santos: Place = { label: "Santos", lat: -23.96, lng: -46.33 };

const block = (over: Partial<PlanItem>): PlanItem => ({
  id: "x", groupId: "g1", day: "2027-07-05", kind: "stop", startMin: 600, endMin: 630, title: "t", subtitle: null, companyId: null,
  place: tivoli, locationPrecision: null, status: null, statusNote: null, notes: null, hostContactId: null, hostName: null, hostRole: null,
  distanceM: null, durationS: null, roadNames: [], polyline: null, isEstimate: false, sort: 0, ...over,
});
const trip = { startDate: "2027-07-05", endDate: "2027-07-09", startPlace: santos, endPlace: null };

describe("planFrame", () => {
  it("starts at a pickup and ends at a drop-off", () => {
    const frame = planFrame(
      [
        block({ id: "f", kind: "finish", day: "2027-07-09", startMin: 900, endMin: 915, place: gru }),
        block({ id: "s", kind: "start", day: "2027-07-05", startMin: 300, endMin: 315, place: tivoli }),
      ],
      trip,
    );
    expect(frame).toEqual({
      origin: tivoli,
      destination: gru,
      days: ["2027-07-05", "2027-07-06", "2027-07-07", "2027-07-08", "2027-07-09"],
      firstDayStartMin: 315,
      arriveByMin: 900,
    });
  });

  it("is null with no anchors and no trip start", () => {
    expect(planFrame([], { ...trip, startPlace: null })).toBeNull();
  });

  it("takes the frame from the trip when there is only a stop", () => {
    const frame = planFrame([block({ kind: "stop", day: "2027-07-07" })], trip);
    expect(frame).toEqual({ origin: santos, destination: santos, days: ["2027-07-05", "2027-07-06", "2027-07-07", "2027-07-08", "2027-07-09"] });
  });
});
