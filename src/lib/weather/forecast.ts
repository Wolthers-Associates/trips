import "server-only";
import { logPlacesFailure } from "@/lib/places/log";
import { weatherKind, type DayWeather } from "./format";

const pad = (n: number) => String(n).padStart(2, "0");

/* eslint-disable @typescript-eslint/no-explicit-any */
// Google Weather API: 10-day daily forecast for one spot, keyed by the local
// date (YYYY-MM-DD). Never throws: on any failure it logs once and returns {}.
export async function forecastFor(p: { lat: number; lng: number }): Promise<Record<string, DayWeather>> {
  const url =
    `https://weather.googleapis.com/v1/forecast/days:lookup?location.latitude=${p.lat.toFixed(2)}` +
    `&location.longitude=${p.lng.toFixed(2)}&days=10&pageSize=10&languageCode=en&unitsSystem=METRIC`;
  try {
    const res = await fetch(url, {
      headers: { "X-Goog-Api-Key": process.env.GOOGLE_MAPS_SERVER_KEY ?? "" },
      next: { revalidate: 10800 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      await logPlacesFailure("Weather forecast", res);
      return {};
    }
    const json: { forecastDays?: any[] } = await res.json();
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
      out[`${date.year}-${pad(date.month)}-${pad(date.day)}`] = {
        condition: cond?.description?.text ?? "",
        kind: weatherKind(cond?.type),
        highC: Math.round(high),
        lowC: Math.round(low),
        rainPercent: rain,
      };
    }
    return out;
  } catch (e) {
    await logPlacesFailure("Weather forecast", e);
    return {};
  }
}
