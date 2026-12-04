import { tripDays } from "@/lib/trips/format";
import { isPlaceKind, type Place, type PlanItem } from "@/lib/trips/types";

export interface PlanFrame {
  origin: Place;
  destination: Place;
  days: string[];
  firstDayStartMin?: number;
  arriveByMin?: number;
}

// Where Plan route starts and ends, and on which days. A pickup (start) and a
// drop-off (finish) placed by hand win over the trip's own places and dates; a
// stop changes neither (the drives join through it afterwards).
// `groupItems` must already be the group's blocks (see blocksOfGroup).
export function planFrame(
  groupItems: PlanItem[],
  trip: { startDate: string; endDate: string; startPlace: Place | null; endPlace: Place | null },
): PlanFrame | null {
  const anchors = groupItems
    .filter((i) => isPlaceKind(i.kind) && i.startMin != null && i.place)
    .sort((a, b) => a.day.localeCompare(b.day) || a.startMin! - b.startMin!);
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  const start = first?.kind === "start" ? first : undefined;
  const finish = last?.kind === "finish" ? last : undefined;

  const origin = start?.place ?? trip.startPlace;
  if (!origin) return null;
  const destination = finish?.place ?? trip.endPlace ?? origin;

  return {
    origin,
    destination,
    days: tripDays(start ? start.day : trip.startDate, finish ? finish.day : trip.endDate),
    ...(start?.endMin != null ? { firstDayStartMin: start.endMin } : {}),
    ...(finish?.startMin != null ? { arriveByMin: finish.startMin } : {}),
  };
}
