import { shortPlaceName } from "@/lib/places/short-name";
import { formatClock, formatDuration, formatKm, formatShortDate } from "./format";
import { legLine } from "./leg-time";
import { onBoardText } from "./segments";
import type { Place, PlanItem, VisitStatus } from "./types";

// Shared wording for the itinerary page, the calendar and the client email.

export function driveHeadline(item: PlanItem): string {
  return item.roadNames.length ? `${item.title} (${item.roadNames.join(", ")})` : item.title;
}

export const isWalk = (i: Pick<PlanItem, "kind" | "title">) => i.kind === "drive" && i.title.startsWith("Walk to");

export function driveDetail(item: PlanItem): string {
  const parts = [`${isWalk(item) ? "Walk" : "Drive"} ${item.isEstimate ? "≈ " : ""}${formatDuration((item.durationS ?? 0) / 60)}`];
  // formatKm rounds to whole km, so a short walk would read "0 km": leave it out under 1 km.
  if (item.distanceM && (!isWalk(item) || item.distanceM >= 1000)) parts.push(formatKm(item.distanceM));
  return parts.join(" · ");
}

const STATUS_LABEL: Record<VisitStatus, string> = { confirmed: "Confirmed", proposed: "Pending", declined: "Declined" };

export function statusLabel(status: VisitStatus): string {
  return STATUS_LABEL[status];
}

export function visitDuration(item: PlanItem): string | null {
  return item.startMin != null && item.endMin != null ? formatDuration(item.endMin - item.startMin) : null;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "1 visit · 5h 30 drive · 1 flight": what a day holds, for the day header. */
export function dayCountLine(items: PlanItem[]): string {
  const visits = items.filter((i) => i.kind === "visit").length;
  const driveMin = items.filter((i) => i.kind === "drive" && !isWalk(i)).reduce((sum, i) => sum + (i.durationS ?? 0), 0) / 60;
  const flights = items.filter((i) => i.kind === "flight").length;
  const trains = items.filter((i) => i.kind === "train").length;
  const parts = [visits === 0 ? "No visits" : plural(visits, "visit")];
  if (driveMin > 0) parts.push(`${formatDuration(driveMin)} drive`);
  if (flights > 0) parts.push(plural(flights, "flight"));
  if (trains > 0) parts.push(plural(trains, "train"));
  return parts.join(" · ");
}

const endName = (p: Place | null | undefined) => (p ? shortPlaceName({ name: p.label, lat: p.lat, lng: p.lng, town: p.town }) : "");

/** "Lands 13:05 at ZRH (flight from GRU)" / "Arrives 15:15 at Zürich HB (train from Basel SBB)". */
export function landingLine(leg: PlanItem): string {
  const verb = leg.kind === "train" ? "Arrives" : "Lands";
  const at = endName(leg.toPlace);
  const from = endName(leg.place);
  return [verb, leg.endMin != null ? formatClock(leg.endMin) : "", at && `at ${at}`, `(${leg.kind}${from ? ` from ${from}` : ""})`]
    .filter(Boolean)
    .join(" ");
}

/** What a leg reads (`whole` is its full row: a piece's times are cut at midnight) as on one day: the title and its line on the day it leaves, one line on the day it lands, the middle days "On the flight ...". */
export function legDayText(item: PlanItem, whole: PlanItem = item): { title: string; detail: string | null } {
  if (item.piece === "last") return { title: landingLine(item), detail: null };
  if (item.piece === "middle") return { title: onBoardText(item), detail: null };
  const ref = whole.bookingRef ? ` · ${whole.bookingRef}` : "";
  return { title: item.title, detail: legLine(whole) + ref };
}

/** "09:00–17:00", with " · until Wed 16 Sep" for an event that runs several days. */
export function eventRange(item: PlanItem): string {
  const hours = item.startMin != null && item.endMin != null ? `${formatClock(item.startMin)}–${formatClock(item.endMin)}` : "";
  const until = item.endDay ? `until ${formatShortDate(item.endDay)}` : "";
  return [hours, until].filter(Boolean).join(" · ");
}
