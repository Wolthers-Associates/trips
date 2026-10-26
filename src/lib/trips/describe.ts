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
