"use server";

import { revalidatePath } from "next/cache";
import { getViewer, requireStaff } from "@/lib/auth/viewer";
import { addComment, type CommentInput } from "@/lib/trips/comments";
import { renderOverviewEmail } from "@/lib/email/overview";
import { overviewUrls, sendOverview } from "@/lib/email/send";
import { loadTripView } from "@/lib/trips/load";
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

export async function addCommentAction(key: string, input: CommentInput): Promise<{ ok: boolean; error?: string }> {
  const { tripId, canonicalKey } = await tripForKey(key);
  try {
    await addComment(tripId, input, await getViewer());
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
  revalidatePath(`/trips/${canonicalKey}`);
  return { ok: true };
}

// The email is built from the public view so internal notes can't leak.
export async function previewOverviewAction(key: string, intro: string): Promise<string> {
  await requireStaff();
  const { tripId } = await tripForKey(key);
  const trip = await loadTripView(tripId, { kind: "public" });
  return renderOverviewEmail(trip, { intro, ...overviewUrls(trip) }).html;
}

export async function sendOverviewAction(key: string, args: { to: string[]; intro: string }): Promise<{ ok: boolean; error?: string }> {
  const staff = await requireStaff();
  const to = args.to.map((t) => t.trim()).filter((t) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t));
  if (to.length === 0) return { ok: false, error: "Add at least one valid email address." };
  const { tripId, canonicalKey } = await tripForKey(key);
  try {
    await sendOverview({ trip: await loadTripView(tripId, { kind: "public" }), to, intro: args.intro, sender: staff });
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
  revalidatePath(`/trips/${canonicalKey}`, "layout");
  return { ok: true };
}
