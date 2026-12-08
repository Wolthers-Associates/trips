import { formatDuration, formatKm } from "./format";
import type { PlanItem, VisitStatus } from "./types";

// Shared wording for the itinerary page, the calendar and the client email.

export function driveHeadline(item: PlanItem): string {
  return item.roadNames.length ? `${item.title} (${item.roadNames.join(", ")})` : item.title;
}

export const isWalk = (i: PlanItem) => i.kind === "drive" && i.title.startsWith("Walk to");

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

/** "1 visit · 5h 30 drive": what a day holds, for the day header. */
export function dayCountLine(items: PlanItem[]): string {
  const visits = items.filter((i) => i.kind === "visit").length;
  const driveMin = items.filter((i) => i.kind === "drive").reduce((sum, i) => sum + (i.durationS ?? 0), 0) / 60;
  const count = visits === 0 ? "No visits" : visits === 1 ? "1 visit" : `${visits} visits`;
  return driveMin > 0 ? `${count} · ${formatDuration(driveMin)} drive` : count;
}
