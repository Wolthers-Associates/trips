import "server-only";
import { logPlacesFailure } from "@/lib/places/log";
import { weatherKind, type DayWeather, type WeatherKind } from "./format";

const pad = (n: number) => String(n).padStart(2, "0");

const FALLBACK: Record<WeatherKind, string> = {
  sun: "Sunny",
  partly: "Partly cloudy",
  cloud: "Cloudy",
  rain: "Rain",
  storm: "Thunderstorm",
};

/* eslint-disable @typescript-eslint/no-explicit-any */
function parse(json: { forecastDays?: any[] }): Record<string, DayWeather> {
  const out: Record<string, DayWeather> = {};
  for (const d of json.forecastDays ?? []) {
    const date = d.displayDate;
    const high = d.maxTemperature?.degrees;
    const low = d.minTemperature?.degrees;
    if (!date || typeof high !== "number" || typeof low !== "number") continue;
    const cond = d.daytimeForecast?.weatherCondition;
    const rain = Math.max(
      d.daytimeForecast?.precipitation?.probability?.percent ?? 0,
      d.nighttimeForecast?.precipitation?.probability?.percent ?? 0,
    );
    const kind = weatherKind(cond?.type);
    const text = cond?.description?.text;
    out[`${date.year}-${pad(date.month)}-${pad(date.day)}`] = {
      condition: typeof text === "string" && text.trim() ? text : FALLBACK[kind],
      kind,
      highC: Math.round(high),
      lowC: Math.round(low),
      rainPercent: rain,
    };
  }
  return out;
}

// Google Weather API: 10-day daily forecast for one spot, keyed by the local
// date (YYYY-MM-DD). `today` is the trip's local date: the fetch cache may serve
// an old entry once, so when the earliest day is before today we ask once more,
// uncached. Never throws: on any failure it logs once and returns {}.
export async function forecastFor(p: { lat: number; lng: number }, today: string): Promise<Record<string, DayWeather>> {
  const url =
    `https://weather.googleapis.com/v1/forecast/days:lookup?location.latitude=${p.lat.toFixed(2)}` +
    `&location.longitude=${p.lng.toFixed(2)}&days=10&pageSize=10&languageCode=en&unitsSystem=METRIC`;
  const headers = { "X-Goog-Api-Key": process.env.GOOGLE_MAPS_SERVER_KEY ?? "" };
  try {
    let res = await fetch(url, { headers, next: { revalidate: 10800 }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) {
      await logPlacesFailure("Weather forecast", res);
      return {};
    }
    let out = parse(await res.json());
    const earliest = Object.keys(out).sort()[0];
    if (earliest && earliest < today) {
      res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(3000) });
      if (!res.ok) {
        await logPlacesFailure("Weather forecast", res);
        return {};
      }
      out = parse(await res.json());
    }
    return out;
  } catch (e) {
    await logPlacesFailure("Weather forecast", e);
    return {};
  }
}
