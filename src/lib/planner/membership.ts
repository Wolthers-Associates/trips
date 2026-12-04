import type { PlanItem } from "@/lib/trips/types";

// The one place a group's membership is read (spec 7.6 rule 5). Route code
// (replanning, drives, warnings, Plan route, mirroring, hotel search bias)
// asks for a group's blocks here and never filters on groupId itself.
export function blocksOfGroup(items: PlanItem[], groupId: string): PlanItem[] {
  return items.filter((i) => i.groupId === groupId);
}
