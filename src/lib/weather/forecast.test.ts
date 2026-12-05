import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { forecastFor } from "./forecast";

const KEY = "test-key-123";
const URL_EXPECTED =
  "https://weather.googleapis.com/v1/forecast/days:lookup?location.latitude=-21.47&location.longitude=-46.73&days=10&pageSize=10&languageCode=en&unitsSystem=METRIC";

const TODAY = "2026-12-14";
const day = {
  displayDate: { year: 2026, month: 12, day: 14 },
  maxTemperature: { degrees: 26.6 },
  minTemperature: { degrees: 17.5 },
  daytimeForecast: {
    weatherCondition: { type: "LIGHT_RAIN", description: { text: "Light rain" } },
    precipitation: { probability: { percent: 40 } },
  },
  nighttimeForecast: { precipitation: { probability: { percent: 70 } } },
};

beforeEach(() => {
  process.env.GOOGLE_MAPS_SERVER_KEY = KEY;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("forecastFor", () => {
  it("asks Google once with the key in a header", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ forecastDays: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await forecastFor({ lat: -21.4711, lng: -46.7349 }, TODAY);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(URL_EXPECTED);
    expect(String(url)).not.toContain("key=");
    expect(init.headers["X-Goog-Api-Key"]).toBe(KEY);
    expect(init.next.revalidate).toBe(10800);
    expect(init.signal).toBeDefined();
  });

  it("maps Google's local dates", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ forecastDays: [day] }), { status: 200 })));
    expect(await forecastFor({ lat: -21.47, lng: -46.73 }, TODAY)).toEqual({
      "2026-12-14": { condition: "Light rain", kind: "rain", highC: 27, lowC: 18, rainPercent: 70 },
    });
  });

  it("returns nothing and logs once when Google refuses", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { status: "PERMISSION_DENIED", message: "blocked" } }), { status: 403 }),
      ),
    );
    expect(await forecastFor({ lat: 1, lng: 2 }, TODAY)).toEqual({});
    expect(err).toHaveBeenCalledTimes(1);
    const line = String(err.mock.calls[0][0]);
    expect(line).toContain("Weather forecast");
    expect(line).toContain("403");
    expect(line).toContain("PERMISSION_DENIED");
    expect(line).not.toContain(KEY);
  });

  it("returns nothing and logs once when Google times out", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError")));
    expect(await forecastFor({ lat: 1, lng: 2 }, TODAY)).toEqual({});
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0][0])).toContain("Weather forecast");
  });

  it("returns nothing and logs once when a 200 body is not JSON", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>oops</html>", { status: 200 })));
    expect(await forecastFor({ lat: 1, lng: 2 }, TODAY)).toEqual({});
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0][0])).toContain("Weather forecast");
  });

  describe("stale cache", () => {
    const yesterday = { ...day, displayDate: { year: 2026, month: 12, day: 13 } };
    const respond = (days: unknown[]) => new Response(JSON.stringify({ forecastDays: days }), { status: 200 });

    it("refetches once, uncached, when the first day is before today", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(respond([yesterday]))
        .mockResolvedValueOnce(respond([day]));
      vi.stubGlobal("fetch", fetchMock);
      const out = await forecastFor({ lat: -21.47, lng: -46.73 }, TODAY);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const [url2, init2] = fetchMock.mock.calls[1];
      expect(url2).toBe(URL_EXPECTED);
      expect(init2.cache).toBe("no-store");
      expect(init2.next).toBeUndefined();
      expect(init2.headers["X-Goog-Api-Key"]).toBe(KEY);
      expect(init2.signal).toBeDefined();
      expect(Object.keys(out)).toEqual(["2026-12-14"]);
    });

    it("does not refetch a fresh response", async () => {
      const fetchMock = vi.fn().mockResolvedValue(respond([day]));
      vi.stubGlobal("fetch", fetchMock);
      await forecastFor({ lat: -21.47, lng: -46.73 }, TODAY);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("never loops: a still-stale refetch is returned after one retry", async () => {
      const fetchMock = vi.fn().mockImplementation(async () => respond([yesterday]));
      vi.stubGlobal("fetch", fetchMock);
      await forecastFor({ lat: -21.47, lng: -46.73 }, TODAY);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("returns nothing and logs once when the refetch fails", async () => {
      const err = vi.spyOn(console, "error").mockImplementation(() => {});
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(respond([yesterday]))
        .mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"));
      vi.stubGlobal("fetch", fetchMock);
      expect(await forecastFor({ lat: -21.47, lng: -46.73 }, TODAY)).toEqual({});
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(err).toHaveBeenCalledTimes(1);
    });
  });

  describe("missing description", () => {
    const withType = (type: string, text?: string) => ({
      ...day,
      daytimeForecast: { ...day.daytimeForecast, weatherCondition: { type, ...(text !== undefined ? { description: { text } } : {}) } },
    });
    it.each([
      ["CLEAR", "Sunny"],
      ["PARTLY_CLOUDY", "Partly cloudy"],
      ["CLOUDY", "Cloudy"],
      ["LIGHT_RAIN", "Rain"],
      ["THUNDERSTORM", "Thunderstorm"],
    ])("falls back for %s", async (type, expected) => {
      for (const text of [undefined, "", "  "]) {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ forecastDays: [withType(type, text)] }), { status: 200 })));
        const out = await forecastFor({ lat: 1, lng: 2 }, TODAY);
        expect(out["2026-12-14"].condition).toBe(expected);
      }
    });
  });
});
