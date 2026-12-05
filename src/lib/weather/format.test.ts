import { describe, expect, it } from "vitest";
import { formatRain, formatTemps, formatWeather, weatherKind } from "./format";

const w = (rainPercent: number) => ({ condition: "Rain", kind: "rain" as const, highC: 27, lowC: 18, rainPercent });

describe("formatWeather", () => {
  it("reads high / low and the chance of rain", () => {
    expect(formatWeather(w(60))).toBe("27° / 18° · 60% rain");
  });
  it("leaves out rain under 20%", () => {
    expect(formatWeather(w(19))).toBe("27° / 18°");
    expect(formatWeather(w(20))).toBe("27° / 18° · 20% rain");
  });
});

describe("formatTemps and formatRain", () => {
  it("are the two halves of formatWeather, rain only from 20%", () => {
    expect(formatTemps(w(60))).toBe("27° / 18°");
    expect(formatRain(w(60))).toBe("60% rain");
    expect(formatRain(w(19))).toBeNull();
  });
});

describe("weatherKind", () => {
  it("maps Google's condition types", () => {
    expect(weatherKind("THUNDERSHOWER")).toBe("storm");
    expect(weatherKind("LIGHT_RAIN_SHOWERS")).toBe("rain");
    expect(weatherKind("PARTLY_CLOUDY")).toBe("partly");
    expect(weatherKind("MOSTLY_CLEAR")).toBe("sun");
    expect(weatherKind("CLOUDY")).toBe("cloud");
    expect(weatherKind("WINDY")).toBe("cloud");
    expect(weatherKind(undefined)).toBe("cloud");
  });
});
