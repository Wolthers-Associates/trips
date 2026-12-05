import type { WeatherKind } from "@/lib/weather/format";

const CLOUD = "M7 18h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 9.5 4.25 4.25 0 0 0 7 18Z";

// Five line icons of our own, drawn in the text colour so they suit any bar.
const SHAPES: Record<WeatherKind, React.ReactNode> = {
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
    </>
  ),
  partly: (
    <>
      <path d="M9 3v1.5M3.5 8.5H5M4.9 4.4l1 1M13.1 4.4l-1 1" />
      <path d="M8.2 11.2A3.5 3.5 0 1 1 13 6.5" />
      <path d="M9 20h8a3.5 3.5 0 0 0 .4-6.98A4.6 4.6 0 0 0 9 12.5 3.75 3.75 0 0 0 9 20Z" />
    </>
  ),
  cloud: <path d={CLOUD} />,
  rain: (
    <>
      <path d="M7 15h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 6.5 4.25 4.25 0 0 0 7 15Z" />
      <path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3" />
    </>
  ),
  storm: (
    <>
      <path d="M7 15h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 6.5 4.25 4.25 0 0 0 7 15Z" />
      <path d="M12.5 15l-2 3h3l-2 3" />
    </>
  ),
};

export default function WeatherIcon({ kind, label }: { kind: WeatherKind; label: string }) {
  return (
    <svg
      role="img"
      aria-label={label}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="flex-none"
    >
      {SHAPES[kind]}
    </svg>
  );
}
