import { afterEach, describe, expect, it, vi } from "vitest";
import { searchPlaces } from "./search";

afterEach(() => vi.unstubAllGlobals());

describe("searchPlaces", () => {
  it("asks Places for lodging within 15 km and maps the results", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        places: [{ id: "p1", displayName: { text: "Hotel Guaxupé" }, formattedAddress: "Centro", addressComponents: [{ longText: "Guaxupé", types: ["locality", "political"] }], location: { latitude: -21.3, longitude: -46.7 }, rating: 4.4, userRatingCount: 210, regularOpeningHours: { periods: [{ open: { day: 0, hour: 0, minute: 0 } }] } }],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const hits = await searchPlaces("hotel", { lat: -21.3, lng: -46.7 });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.includedTypes).toEqual(["lodging"]);
    expect(body.locationRestriction.circle.radius).toBe(15000);
    expect(hits).toEqual([{ placeId: "p1", name: "Hotel Guaxupé", address: "Centro", lat: -21.3, lng: -46.7, rating: 4.4, ratingCount: 210, town: "Guaxupé", hours: [{ open: { day: 0, hour: 0, minute: 0 }, close: null }] }]);
    expect(fetchMock.mock.calls[0][1].headers["X-Goog-FieldMask"]).toContain("places.regularOpeningHours");
    // The hotel's own town: a night is filed under it, not under wherever the day's drive ended when it was chosen.
    expect(fetchMock.mock.calls[0][1].headers["X-Goog-FieldMask"]).toContain("places.addressComponents");
  });

  it("asks for restaurants within 8 km for lunch, and returns nothing on error", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    expect(await searchPlaces("lunch", { lat: 0, lng: 0 })).toEqual([]);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.includedTypes).toEqual(["restaurant"]);
    expect(body.locationRestriction.circle.radius).toBe(8000);
  });

  it("logs Google's reason and still returns nothing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: { status: "PERMISSION_DENIED", message: "blocked" } }) }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await searchPlaces("hotel", { lat: -22, lng: -47 })).toEqual([]);
    const line = String(log.mock.calls[0][0]);
    expect(line).toContain("403");
    expect(line).toContain("PERMISSION_DENIED");
    expect(line).toContain("blocked");
    log.mockRestore();
  });
});
