import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { forecastFor } from "./forecast";

const KEY = "test-key-123";
const URL_EXPECTED =
  "https://weather.googleapis.com/v1/forecast/days:lookup?location.latitude=-21.47&location.longitude=-46.73&days=10&pageSize=10&languageCode=en&unitsSystem=METRIC";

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
    await forecastFor({ lat: -21.4711, lng: -46.7349 });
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
    expect(await forecastFor({ lat: -21.47, lng: -46.73 })).toEqual({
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
    expect(await forecastFor({ lat: 1, lng: 2 })).toEqual({});
    expect(err).toHaveBeenCalledTimes(1);
    const line = String(err.mock.calls[0][0]);
    expect(line).toContain("Weather forecast");
    expect(line).toContain("403");
    expect(line).toContain("PERMISSION_DENIED");
    expect(line).not.toContain(KEY);
  });

  it("returns nothing when Google times out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError")));
    expect(await forecastFor({ lat: 1, lng: 2 })).toEqual({});
  });
});
