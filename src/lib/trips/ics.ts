import { driveHeadline } from "./describe";
import type { TripView } from "./types";

const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n");
const stamp = (day: string, min: number) =>
  `${day.replace(/-/g, "")}T${String(Math.floor(min / 60)).padStart(2, "0")}${String(min % 60).padStart(2, "0")}00`;

// "Add day to calendar": the day's timed items as floating local times, so
// they land at the same clock time in whichever calendar opens them.
export function buildDayIcs(trip: TripView, day: string): string {
  const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const events = trip.items
    .filter((i) => i.day === day && i.kind !== "overnight" && i.startMin != null && i.endMin != null)
    .flatMap((i) => [
      "BEGIN:VEVENT",
      `UID:${i.id}@trips.wolthers.com`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(day, i.startMin!)}`,
      `DTEND:${stamp(day, i.endMin!)}`,
      `SUMMARY:${escape(i.kind === "drive" ? driveHeadline(i) : i.title)}`,
      ...(i.place ? [`LOCATION:${escape(i.place.town ?? i.place.label)}`] : []),
      `DESCRIPTION:${escape(`${trip.title} (${trip.key})`)}`,
      "END:VEVENT",
    ]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Wolthers//Trips//EN", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR"].join("\r\n");
}
