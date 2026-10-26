import { describe, expect, it } from "vitest";
import { rankPlaces, type PlaceHit } from "./rank";

const near = { lat: -21.3, lng: -46.7 };
const hit = (p: Partial<PlaceHit>): PlaceHit => ({ placeId: "x", name: "x", address: "", lat: -21.3, lng: -46.7, rating: null, ratingCount: 0, ...p });

describe("rankPlaces", () => {
  it("puts places Wolthers has used first, then rating, then distance", () => {
    const a = hit({ placeId: "A", name: "A", rating: 4.8, lat: -21.35 });
    const b = hit({ placeId: "B", name: "B", rating: 4.1, lat: -21.4 });
    const c = hit({ placeId: "C", name: "C", rating: null, lat: -21.31 });
    const ranked = rankPlaces([a, c, b], { B: 6 }, near);
    expect(ranked.map((r) => r.placeId)).toEqual(["B", "A", "C"]);
    expect(ranked[0].usedCount).toBe(6);
    expect(ranked[1].distanceKm).toBeGreaterThan(5);
  });

  it("breaks equal ratings by distance", () => {
    const far = hit({ placeId: "far", rating: 4.5, lat: -21.5 });
    const close = hit({ placeId: "close", rating: 4.5, lat: -21.31 });
    expect(rankPlaces([far, close], {}, near).map((r) => r.placeId)).toEqual(["close", "far"]);
  });
});
