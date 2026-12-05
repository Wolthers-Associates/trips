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

export function formatWeather(w: DayWeather): string {
  const line = `${w.highC}° / ${w.lowC}°`;
  return w.rainPercent >= 20 ? `${line} · ${w.rainPercent}% rain` : line;
}
