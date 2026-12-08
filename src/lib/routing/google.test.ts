import { afterEach, describe, expect, it, vi } from "vitest";
import { computeAlternatives, computeDurationMatrix } from "./google";

afterEach(() => vi.unstubAllGlobals());

describe("google routing client", () => {
  it("parses route alternatives with flattened steps", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        routes: [{
          distanceMeters: 440000, duration: "19800s", polyline: { encodedPolyline: "enc" },
          legs: [{ steps: [{ distanceMeters: 60000, navigationInstruction: { instructions: "Pegue a Rod. dos Imigrantes" } }, { distanceMeters: 5 }] }],
        }],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const alts = await computeAlternatives({ lat: 1, lng: 2 }, { lat: 3, lng: 4 });
    expect(alts).toEqual([{ distanceM: 440000, durationS: 19800, polyline: "enc",
      steps: [{ distanceM: 60000, instruction: "Pegue a Rod. dos Imigrantes" }, { distanceM: 5, instruction: "" }] }]);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ travelMode: "DRIVE", computeAlternativeRoutes: true, languageCode: "pt-BR", routingPreference: "TRAFFIC_UNAWARE" });
  });

  it("asks for a walking route without the drive-only fields", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ routes: [] }) });
    vi.stubGlobal("fetch", fetchMock);
    await computeAlternatives({ lat: 1, lng: 2 }, { lat: 3, lng: 4 }, "WALK");
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ travelMode: "WALK", languageCode: "pt-BR", units: "METRIC" });
    expect(body).not.toHaveProperty("routingPreference");
    expect(body).not.toHaveProperty("computeAlternativeRoutes");
  });

  it("fills a duration matrix, Infinity where no route exists", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        { originIndex: 0, destinationIndex: 1, duration: "600s", condition: "ROUTE_EXISTS" },
        { originIndex: 1, destinationIndex: 0, condition: "ROUTE_NOT_FOUND" },
      ],
    }));
    const m = await computeDurationMatrix([{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }]);
    expect(m).toEqual([[0, 600], [Infinity, 0]]);
  });
});
