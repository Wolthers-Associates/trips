import { isLegKind, type PlanItem } from "./types";

export type Piece = "first" | "middle" | "last";

/** True when the row ends on a later day than it starts. */
export function runsPastDay(item: PlanItem): boolean {
  return item.endDay != null && item.endDay > item.day;
}

// A multi-day row is one row in the plan, but each day has to draw its own part.
// A leg (flight, train) leaves at its start and lands at its end, so the first
// day runs to midnight and the last starts at midnight. An event, or anything
// else with an end day, keeps its daily hours on every day.
function pieceOn(item: PlanItem, day: string): PlanItem {
  const piece: Piece = day === item.day ? "first" : day === item.endDay ? "last" : "middle";
  if (!isLegKind(item.kind)) return { ...item, day, piece };
  const startMin = piece === "first" ? item.startMin : 0;
  const endMin = piece === "last" ? item.endMin : 1440;
  return { ...item, day, startMin, endMin, piece };
}

/** The rows on `day`, plus a piece of each multi-day row that runs through it. One-day rows come back as the same objects. */
export function itemsOnDay(items: PlanItem[], day: string): PlanItem[] {
  const out: PlanItem[] = [];
  for (const i of items) {
    if (!runsPastDay(i)) {
      if (i.day === day) out.push(i);
    } else if (i.day <= day && day <= i.endDay!) out.push(pieceOn(i, day));
  }
  return out;
}

/** The flight or train the group is on through the night after `day` (day <= d < endDay), if any. */
export function nightOnBoard(items: PlanItem[], day: string): PlanItem | undefined {
  return items.find((i) => isLegKind(i.kind) && i.endDay != null && i.day <= day && day < i.endDay);
}

/** "On the flight GRU → ZRH": the hotel row's text for a night spent on a leg. */
export function onBoardText(leg: PlanItem): string {
  return `On the ${leg.kind} ${leg.title.replace(/^(flight|train)\s+/i, "")}`;
}
