import { describe, expect, it } from "vitest";
import { item, johJohTrip } from "@/test/trip-fixture";
import { buildStaticMapUrl } from "./static-map";

describe("buildStaticMapUrl", () => {
  it("draws each drive's encoded polyline and marks the stops", () => {
    const url = buildStaticMapUrl(johJohTrip(), "KEY");
    expect(url).toContain("https://maps.googleapis.com/maps/api/staticmap?");
    expect(url).toContain(encodeURIComponent("enc:abc"));
    expect(url).toContain("key=KEY");
  });

  it("falls back to straight lines when polylines make the URL too long", () => {
    const trip = johJohTrip();
    trip.items[0].polyline = "a".repeat(10_000);
    trip.items[5].polyline = "b".repeat(10_000);
    const url = buildStaticMapUrl(trip, "KEY");
    expect(url.length).toBeLessThan(16_000);
    expect(url).not.toContain("enc");
  });

  it("marks a leg's two ends and draws it airport to airport, along the great circle", () => {
    const leg = item({
      kind: "flight", place: { label: "GRU", lat: -23.4356, lng: -46.4731 }, toPlace: { label: "ZRH", lat: 47.4582, lng: 8.5555 },
    });
    const url = decodeURIComponent(buildStaticMapUrl(johJohTrip({ startPlace: null, items: [leg] }), "KEY"));
    expect(url).toContain("-23.43560,-46.47310");
    expect(url).toContain("47.45820,8.55550");
    expect(url).toContain("path=weight:3|color:0x2D5A47aa|geodesic:true|-23.43560,-46.47310|47.45820,8.55550");
  });

  it("draws a flight beside the drives, and keeps it when the drives fall back to straight lines", () => {
    const leg = item({
      id: "fl", kind: "flight", place: { label: "UDI", lat: -18.8836, lng: -48.2259 }, toPlace: { label: "CGH", lat: -23.6261, lng: -46.6564 },
    });
    const trip = johJohTrip();
    trip.items.push(leg);
    expect(decodeURIComponent(buildStaticMapUrl(trip, "KEY"))).toContain("geodesic:true|-18.88360,-48.22590|-23.62610,-46.65640");
    trip.items[0].polyline = "a".repeat(10_000);
    trip.items[5].polyline = "b".repeat(10_000);
    const fallback = decodeURIComponent(buildStaticMapUrl(trip, "KEY"));
    expect(fallback).not.toContain("enc");
    expect(fallback).toContain("geodesic:true|-18.88360,-48.22590|-23.62610,-46.65640");
  });
});
