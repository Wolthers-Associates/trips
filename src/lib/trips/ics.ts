import { driveHeadline } from "./describe";
import { utcMinutes } from "./leg-time";
import { itemsOnDay } from "./segments";
import { isLegKind, type PlanItem, type TripView } from "./types";

export const escapeIcs = (s: string) => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");
const stamp = (day: string, min: number) =>
  `${day.replace(/-/g, "")}T${String(Math.floor(min / 60)).padStart(2, "0")}${String(min % 60).padStart(2, "0")}00`;
// A real instant, for a flight or train: YYYYMMDDTHHMMSSZ.
const utcStamp = (day: string, min: number, zone: string) =>
  new Date(utcMinutes(day, min, zone) * 60_000).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

// "Add day to calendar": the day's timed items as floating local times, so
// they land at the same clock time in whichever calendar opens them. A flight
// or train is written in UTC (it crosses zones) and goes in every day's file
// it touches, with the whole row's times; a booking code never goes in a file
// that can be forwarded.
export function buildDayIcs(trip: TripView, day: string): string {
  const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const whole = (i: PlanItem) => trip.items.find((x) => x.id === i.id) ?? i;
  const events = itemsOnDay(trip.items, day)
    .map((p) => (isLegKind(p.kind) ? whole(p) : p))
    .filter((i) => i.kind !== "overnight" && i.startMin != null && i.endMin != null)
    .flatMap((i) => {
      const leg = isLegKind(i.kind) && i.zone && i.toZone;
      const startDay = i.day;
      const endDay = i.endDay ?? i.day;
      // A multi-day event is one VEVENT per day (its daily hours), so its pieces carry the piece's day.
      const eventDay = isLegKind(i.kind) ? startDay : day;
      const row = whole(i);
      const multiDay = !isLegKind(i.kind) && row.endDay != null && row.endDay !== row.day;
      return [
        "BEGIN:VEVENT",
        `UID:${i.id}${multiDay ? `-${day}` : ""}@trips.wolthers.com`,
        `DTSTAMP:${now}`,
        leg ? `DTSTART:${utcStamp(startDay, i.startMin!, i.zone!)}` : `DTSTART:${stamp(eventDay, i.startMin!)}`,
        leg ? `DTEND:${utcStamp(endDay, i.endMin!, i.toZone!)}` : `DTEND:${stamp(isLegKind(i.kind) ? endDay : eventDay, i.endMin!)}`,
        `SUMMARY:${escapeIcs(i.kind === "drive" ? driveHeadline(i) : i.title)}`,
        ...(i.place ? [`LOCATION:${escapeIcs(i.place.town ?? i.place.label)}`] : []),
        `DESCRIPTION:${escapeIcs(`${trip.title} (${trip.key})`)}`,
        "END:VEVENT",
      ];
    });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Wolthers//Trips//EN", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR"].join("\r\n");
}
