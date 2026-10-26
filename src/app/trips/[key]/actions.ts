"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth/viewer";
import { planTrip, type PlanTripResult } from "@/lib/planner/plan-trip";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveTripKey } from "@/lib/trips/keys";

async function tripForKey(key: string) {
  const resolved = await resolveTripKey(key);
  if (!resolved) throw new Error("TRIP_NOT_FOUND");
  return resolved;
}

async function firstGroupId(tripId: string): Promise<string> {
  const { data } = await createAdminClient()
    .from("trip_groups")
    .select("id")
    .eq("trip_id", tripId)
    .order("sort")
    .limit(1)
    .maybeSingle();
  if (!data) throw new Error("TRIP_HAS_NO_GROUP");
  return data.id;
}

export async function planTripAction(key: string, companyIds: string[], replace: boolean): Promise<PlanTripResult> {
  await requireStaff();
  const { tripId, canonicalKey } = await tripForKey(key);
  const result = await planTrip({ tripId, groupId: await firstGroupId(tripId), companyIds, replace });
  revalidatePath(`/trips/${canonicalKey}`, "layout");
  return result;
}
