import { createAdminClient } from "@/lib/supabase/admin";

// Every trip plans in at least one group. Trips the old app creates after the
// migration have none yet, so the first one is made on demand.
export async function ensureGroupId(tripId: string): Promise<string> {
  const admin = createAdminClient();
  const { data } = await admin.from("trip_groups").select("id").eq("trip_id", tripId).order("sort").limit(1).maybeSingle();
  if (data) return data.id;
  const { data: created, error } = await admin
    .from("trip_groups")
    .insert({ trip_id: tripId, name: "Main", sort: 0 })
    .select("id")
    .single();
  if (error || !created) throw new Error(`Could not create the trip's plan group: ${error?.message ?? "unknown"}`);
  return created.id;
}
