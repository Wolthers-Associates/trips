export type WeatherKind = "sun" | "partly" | "cloud" | "rain" | "storm";

export interface DayWeather {
  condition: string;
  kind: WeatherKind;
  /** Whole degrees C. */
  highC: number;
  lowC: number;
  rainPercent: number;
}

export const WEATHER_CREDIT = "Source: Includes weather data from Google.";

/** The icon for one of Google's weatherCondition types. */
export function weatherKind(type: string | undefined): WeatherKind {
  const t = (type ?? "").toUpperCase();
  if (t.includes("THUNDER")) return "storm";
  if (["RAIN", "SHOWER", "DRIZZLE", "SNOW", "HAIL", "SLEET"].some((w) => t.includes(w))) return "rain";
  if (t.includes("PARTLY")) return "partly";
  if (t.includes("CLEAR")) return "sun";
  return "cloud";
}

export function formatTemps(w: DayWeather): string {
  return `${w.highC}° / ${w.lowC}°`;
}

/** The chance of rain, only when it is 20% or more. */
export function formatRain(w: DayWeather): string | null {
  return w.rainPercent >= 20 ? `${w.rainPercent}% rain` : null;
}

export function formatWeather(w: DayWeather): string {
  const rain = formatRain(w);
  return rain ? `${formatTemps(w)} · ${rain}` : formatTemps(w);
}
