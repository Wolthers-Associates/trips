import { formatWeather, type DayWeather } from "@/lib/weather/format";
import WeatherIcon from "./WeatherIcon";

// Icon and text inherit the colour, so this sits on the white calendar and on the coloured trip-page bar.
export default function DayWeatherLine({ weather }: { weather: DayWeather }) {
  return (
    <span title={`${weather.condition} · ${formatWeather(weather)}`} className="flex min-w-0 items-center gap-1">
      <WeatherIcon kind={weather.kind} label={weather.condition} />
      <span className="min-w-0 truncate">{formatWeather(weather)}</span>
    </span>
  );
}
