import { formatDuration, formatKm } from "./format";
import type { PlanItem, VisitStatus } from "./types";

// Shared wording for the itinerary page, the calendar and the client email.

export function driveHeadline(item: PlanItem): string {
  return item.roadNames.length ? `${item.title} (${item.roadNames.join(", ")})` : item.title;
}

export function driveDetail(item: PlanItem): string {
  const parts = [`Drive ${item.isEstimate ? "≈ " : ""}${formatDuration((item.durationS ?? 0) / 60)}`];
  if (item.distanceM) parts.push(formatKm(item.distanceM));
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
