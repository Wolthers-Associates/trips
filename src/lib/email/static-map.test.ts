import { describe, expect, it } from "vitest";
import { johJohTrip } from "@/test/trip-fixture";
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
});
