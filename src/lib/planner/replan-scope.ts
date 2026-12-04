import { createAdminClient } from "@/lib/supabase/admin";
import type { PlanItemKind } from "@/lib/trips/types";
import { daysAround } from "./days-around";
import { replanDay } from "./replan";

function datesBetween(start: string, end: string | null): string[] {
  if (!start || !end) return []; // No end date: no days (as tripDays), not an endless loop.
  const out: string[] = [];
  const [y, m, d] = start.split("-").map(Number);
  for (let t = Date.UTC(y, m - 1, d); ; t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (day > end) break;
    out.push(day);
  }
  return out;
}

async function tripDates(tripId: string): Promise<{ start: string; end: string }> {
  const { data, error } = await createAdminClient().from("trips").select("start_date, end_date").eq("id", tripId).single();
  if (error || !data) throw new Error(error?.message ?? "Trip not found");
  return { start: data.start_date as string, end: data.end_date as string };
}

/** Rebuilds every day of the trip for one group. */
export async function replanGroup(tripId: string, groupId: string): Promise<void> {
  const { start, end } = await tripDates(tripId);
  for (const day of datesBetween(start, end)) await replanDay(tripId, groupId, day);
}

/** A start or finish changes how every day joins up; anything else only touches its days and the next. */
export async function replanFor(tripId: string, groupId: string, kinds: PlanItemKind[], days: string[]): Promise<void> {
  if (kinds.includes("start") || kinds.includes("finish")) return replanGroup(tripId, groupId);
  const { end } = await tripDates(tripId);
  for (const day of daysAround(days, end)) await replanDay(tripId, groupId, day);
}
