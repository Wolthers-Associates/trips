import { shortMealDriveIds } from "@/lib/planner/drives";
import { driveDetail, driveHeadline } from "./describe";
import { formatClock, tripDays } from "./format";
import { escapeIcs } from "./ics";
import { legLine, utcMinutes } from "./leg-time";
import { programmeRows } from "./programme";
import type { Instants } from "./progress";
import { itemsOnDay, runsPastDay } from "./segments";
import { tripTimeZone } from "./time-zone";
import { isLegKind, type Place, type PlanItem, type TripView } from "./types";

// The whole trip as one calendar that people subscribe to (Apple, Google, Outlook). Their calendar asks for it
// again by itself, so a changed plan reaches them; each event keeps its id, so it moves instead of doubling.
// The one-day file (ics.ts) has floating times. A feed can't: Google reads those in the calendar's own zone, so
// every time here is a real instant, in UTC, and each phone shows it on its own clock.

const DEFAULT_MIN = 30;

const compact = (day: string) => day.replace(/-/g, "");
const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const utcStamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

/** RFC 5545: a line holds at most 75 bytes; the rest goes on lines that start with a space. Never splits a character. */
export function foldLine(line: string): string {
  const out: string[] = [];
  let part = "";
  let bytes = 0;
  for (const ch of line) {
    const size = new TextEncoder().encode(ch).length;
    if (bytes + size > 75) {
      out.push(part);
      part = " ";
      bytes = 1;
    }
    part += ch;
    bytes += size;
  }
  return [...out, part].join("\r\n");
}

// The zone an item's clock times are in. Drives and unplaced meals carry none: they take the zone where the group's
// last placed item left them (a flight leaves them where it lands), else that of the next placed one.
function zoneOf(item: PlanItem, trip: TripView): string {
  if (item.zone) return item.zone;
  const when = (i: PlanItem, end: boolean) => `${end ? (i.endDay ?? i.day) : i.day} ${String((end ? i.endMin : i.startMin) ?? 0).padStart(4, "0")}`;
  const placed = trip.items.filter((i) => i.groupId === item.groupId && i.id !== item.id && i.kind !== "overnight" && (i.zone || i.toZone));
  const here = when(item, false);
  const before = placed.filter((i) => when(i, true) <= here).sort((a, b) => when(a, true).localeCompare(when(b, true))).at(-1);
  const after = placed.filter((i) => when(i, false) >= here).sort((a, b) => when(a, false).localeCompare(when(b, false)))[0];
  return before?.toZone ?? before?.zone ?? after?.zone ?? tripTimeZone(trip);
}

function placeText(place: Place): string {
  return place.town && !place.label.includes(place.town) ? `${place.label}, ${place.town}` : place.label;
}

// What the itinerary says about the item to anyone with the link. Never the booking code, notes or emails.
function details(item: PlanItem): string[] {
  if (item.kind === "drive") return [driveDetail(item)];
  if (isLegKind(item.kind)) return [legLine(item)];
  const lines = [item.subtitle, item.hostName && `Hosted by ${item.hostName}`].filter((l): l is string => !!l);
  const programme = programmeRows(item.programme, item.startMin, item.endMin);
  if (programme.length) {
    lines.push("", "Suggested programme");
    for (const r of programme) lines.push(`${formatClock(r.startMin)}–${formatClock(r.endMin)} ${r.label}${r.person ? ` (with ${r.person})` : ""}`);
  }
  return lines;
}

function times(item: PlanItem, trip: TripView): string[] {
  // A hotel night, or anything with no time yet: a line at the top of its day that doesn't mark anyone busy.
  if (item.kind === "overnight" || item.startMin == null) {
    return [`DTSTART;VALUE=DATE:${compact(item.day)}`, `DTEND;VALUE=DATE:${compact(nextDay(item.day))}`, "TRANSP:TRANSPARENT"];
  }
  const { from, to } = span(item, item.startMin, trip);
  return [`DTSTART:${utcStamp(from)}`, `DTEND:${utcStamp(to)}`];
}

/** A timed item's real start and end, on the clock where it is. */
function span(item: PlanItem, startMin: number, trip: TripView): { from: number; to: number } {
  const zone = zoneOf(item, trip);
  const start = utcMinutes(item.day, startMin, zone) * 60_000;
  const end =
    item.endMin == null
      ? start
      : utcMinutes(isLegKind(item.kind) ? (item.endDay ?? item.day) : item.day, item.endMin, isLegKind(item.kind) ? (item.toZone ?? zone) : zone) * 60_000;
  return { from: start, to: end > start ? end : start + DEFAULT_MIN * 60_000 };
}

// A night's hotel has no times: there from 22:00 to 06:00, which only has to fall after the day and before the next.
const NIGHT = { start: 22 * 60, end: 30 * 60 };

/** When each item really starts and ends (ms), for the map's progress. An item with no time has none. */
export function itemInstants(trip: TripView): Instants {
  const out: Instants = {};
  for (const i of trip.items) {
    if (i.kind === "overnight") {
      const zone = zoneOf({ ...i, startMin: NIGHT.start }, trip);
      out[i.id] = { from: utcMinutes(i.day, NIGHT.start, zone) * 60_000, to: utcMinutes(i.day, NIGHT.end, zone) * 60_000 };
    } else if (i.startMin != null) {
      const t = span(i, i.startMin, trip);
      // An event over several days ends on its last one.
      out[i.id] = i.endDay && !isLegKind(i.kind) ? { from: t.from, to: t.to + (Date.parse(i.endDay) - Date.parse(i.day)) } : t;
    }
  }
  return out;
}

/** The trip's items, one per event: a flight or train once, an event that runs several days once a day. */
function feedItems(trip: TripView): { item: PlanItem; uid: string }[] {
  const quiet = new Set([...new Set(trip.items.map((i) => i.day))].flatMap((day) => [...shortMealDriveIds(itemsOnDay(trip.items, day))]));
  return trip.items
    .filter((i) => i.status !== "declined" && !quiet.has(i.id))
    .flatMap((i) =>
      runsPastDay(i) && !isLegKind(i.kind)
        ? tripDays(i.day, i.endDay!).map((day) => ({ item: { ...i, day, endDay: null }, uid: `${i.id}-${day}` }))
        : [{ item: i, uid: i.id }],
    );
}

/** `trip` is the public view of the trip: anyone with the link can subscribe. */
export function buildTripFeed(trip: TripView, tripUrl: string, now = new Date()): string {
  const split = new Set(trip.items.map((i) => i.groupId)).size > 1;
  const groupName = (id: string) => trip.groups.find((g) => g.id === id)?.name;

  const events = feedItems(trip).flatMap(({ item, uid }) => {
    const title = item.kind === "drive" ? driveHeadline(item) : item.title;
    const group = split ? groupName(item.groupId) : null;
    return [
      "BEGIN:VEVENT",
      `UID:${uid}@trips.wolthers.com`,
      `DTSTAMP:${utcStamp(now.getTime())}`,
      ...times(item, trip),
      `SUMMARY:${escapeIcs(group ? `${title} (${group})` : title)}`,
      ...(item.place ? [`LOCATION:${escapeIcs(placeText(item.place))}`, `GEO:${item.place.lat};${item.place.lng}`] : []),
      `DESCRIPTION:${escapeIcs([...details(item), "", tripUrl].join("\n").trim())}`,
      `URL:${tripUrl}`,
      ...(item.kind === "visit" ? [`STATUS:${item.status === "confirmed" ? "CONFIRMED" : "TENTATIVE"}`] : []),
      "END:VEVENT",
    ];
  });

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Wolthers//Trips//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcs(`${trip.title} (${trip.key})`)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...events,
    "END:VCALENDAR",
  ]
    .map(foldLine)
    .join("\r\n")
    .concat("\r\n");
}
