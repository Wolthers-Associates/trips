import { afterEach, describe, expect, it, vi } from "vitest";
import { searchPlacesText } from "./text-search";

const ok = (places: unknown[]) => ({ ok: true, json: async () => ({ places }) }) as Response;

function stub(res: Response) {
  const fetchMock = vi.fn().mockResolvedValue(res);
  vi.stubGlobal("fetch", fetchMock);
  return () => JSON.parse(fetchMock.mock.calls[0][1].body);
}

afterEach(() => vi.unstubAllGlobals());

describe("searchPlacesText", () => {
  it("adds includedType lodging only for a hotel search", async () => {
    let body = stub(ok([]));
    await searchPlacesText("tivoli", { lodging: true, bias: null });
    expect(body().includedType).toBe("lodging");
    body = stub(ok([]));
    await searchPlacesText("tivoli", { lodging: false, bias: null });
    expect(body()).not.toHaveProperty("includedType");
  });

  it("asks for an airport or a train station when the search is for one", async () => {
    let body = stub(ok([]));
    await searchPlacesText("zurich", { lodging: false, bias: null, kind: "airport" });
    expect(body().includedType).toBe("airport");
    body = stub(ok([]));
    await searchPlacesText("zurich hb", { lodging: false, bias: null, kind: "station" });
    expect(body().includedType).toBe("train_station");
  });

  it("biases to a 50 km circle around the bias, and not at all without one", async () => {
    let body = stub(ok([]));
    await searchPlacesText("x y z", { lodging: false, bias: { lat: -22, lng: -47 } });
    expect(body().locationBias).toEqual({ circle: { center: { latitude: -22, longitude: -47 }, radius: 50000 } });
    body = stub(ok([]));
    await searchPlacesText("x y z", { lodging: false, bias: null });
    expect(body()).not.toHaveProperty("locationBias");
  });

  it("always sends regionCode BR and pageSize 10", async () => {
    const body = stub(ok([]));
    await searchPlacesText("campinas", { lodging: false, bias: null });
    expect(body()).toMatchObject({ textQuery: "campinas", regionCode: "BR", pageSize: 10, languageCode: "pt-BR" });
  });

  it("takes the town from locality, else the second-level area, and drops hits without a location", async () => {
    stub(
      ok([
        { id: "a", displayName: { text: "Hotel A" }, formattedAddress: "addr", location: { latitude: -23, longitude: -46 }, rating: 4.5, userRatingCount: 10,
          addressComponents: [{ longText: "SP", types: ["administrative_area_level_1"] }, { longText: "São Paulo", types: ["locality"] }] },
        { id: "b", displayName: { text: "Hotel B" }, location: { latitude: -22, longitude: -47 },
          addressComponents: [{ longText: "Poços", types: ["administrative_area_level_2"] }] },
        { id: "c", displayName: { text: "No spot" } },
      ]),
    );
    const hits = await searchPlacesText("hotel", { lodging: true, bias: null });
    expect(hits.map((h) => [h.placeId, h.town])).toEqual([["a", "São Paulo"], ["b", "Poços"]]);
    expect(hits[0]).toMatchObject({ name: "Hotel A", rating: 4.5, ratingCount: 10, lat: -23, lng: -46 });
  });

  it("throws PLACES_FAILED on a 403 and when the request throws", async () => {
    stub({ ok: false, status: 403 } as Response);
    await expect(searchPlacesText("x y z", { lodging: false, bias: null })).rejects.toThrow("PLACES_FAILED");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(searchPlacesText("x y z", { lodging: false, bias: null })).rejects.toThrow("PLACES_FAILED");
  });

  it("logs Google's reason, never the key, and still throws PLACES_FAILED", async () => {
    process.env.GOOGLE_MAPS_SERVER_KEY = "SECRET-KEY";
    stub({ ok: false, status: 403, json: async () => ({ error: { status: "PERMISSION_DENIED", message: "blocked" } }) } as Response);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(searchPlacesText("x y z", { lodging: false, bias: null })).rejects.toThrow("PLACES_FAILED");
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0][0]);
    expect(line).toContain("403");
    expect(line).toContain("PERMISSION_DENIED");
    expect(line).toContain("blocked");
    expect(line).not.toContain("SECRET-KEY");
    log.mockRestore();
  });

  it("logs the network error's message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("socket hang up")));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(searchPlacesText("x y z", { lodging: false, bias: null })).rejects.toThrow("PLACES_FAILED");
    expect(String(log.mock.calls[0][0])).toContain("socket hang up");
    log.mockRestore();
  });
});
