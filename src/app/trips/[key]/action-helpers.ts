import "server-only";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { UNEXPECTED } from "@/lib/plan-edits/messages";
import { getLeg } from "@/lib/routing/legs";
import { loadTripView, timeToMin, toPlace } from "@/lib/trips/load";
import { ensureGroupId } from "@/lib/trips/groups";
import { resolveTripKey } from "@/lib/trips/keys";
import { arrivalMin, LATEST_START_MIN, mirrorUpdates, type BlockAt } from "@/lib/trips/blocks";
import { blocksOfGroup } from "@/lib/planner/membership";
import type { Place } from "@/lib/trips/types";

// Shared by actions.ts and block-actions.ts. A plain server module (not
// "use server"), because a "use server" file may only export async functions.

export type ActionResult<T = void> = { ok: true; value?: T } | { ok: false; error: string };

// Messages for the failures a person can act on; anything else is logged.
export const MESSAGES: Record<string, string> = {
  STAFF_ONLY: "Only signed-in Wolthers staff can change the plan.",
  TRIP_NOT_FOUND: "This trip no longer exists.",
  ITEM_NOT_FOUND: "That item is no longer in the plan. Reload the page.",
  DAY_OUT_OF_RANGE: "That day is outside the trip.",
  TRIP_NEEDS_A_DAY: "A trip keeps at least one day.",
  MULTI_DAY_ON_EDGE: "A flight or event runs over that day. Change its days in Edit first.",
  BAD_DAY_CHANGE: "Add or take off one day at the start or the end.",
  KEY_TAKEN: "Another trip already uses that key.",
  BAD_KEY: "Use 2–20 letters, numbers, dashes or underscores.",
  BAD_STATUS: "Unknown visit status.",
  BAD_PROGRAMME: "The programme could not be saved: check its times and keep each line under 80 characters.",
  BAD_STAGE: "Unknown trip stage.",
  CONTACT_NOT_FOUND: "That contact is no longer in sys for this company.",
  COMPANY_NOT_FOUND: "That company is no longer in sys.",
  COMPANY_NOT_LOCATED: "That company has no address or city in sys yet.",
  NOTHING_PLANNED: "Nothing is planned yet to add it after. Plan route first, or drag it into a day.",
  HOST_NAME: "Give the host a name.",
  BAD_EMAIL: "That email address doesn't look right.",
  CONTACT_INACTIVE: "That email belongs to someone marked inactive in sys. Reactivate them there first.",
  HOST_SAVED_NOT_SET: "Saved to sys, but couldn't make them host. Pick them from the list.",
  HOST_ROLE_LONG: "Keep the role under 50 characters.",
  HOST_PHONE_LONG: "Keep the phone number under 30 characters.",
  LOCATION_HAS_NO_COORDINATES: "That site has no map position in sys yet.",
  ADDRESS_NEEDS_TOWN: "Give at least the town.",
  ADDRESS_TOO_LONG: "One of the lines is too long. Shorten it and save again.",
  COMPANY_NEEDS_NAME: "Give the company a name.",
  SITE_NEEDS_NAME: "Give the site a name, e.g. Fazenda Boa Vista.",
  BAD_ROLE: "Pick supplier or buyer.",
  BAD_PIN: "The pin should look like -21.31, -46.73 (copy it from Google Maps).",
  SITE_NOT_ON_MAP: "Google can't pin that address. Paste a pin from Google Maps (long-press the spot, copy the numbers).",
  PIN_FAR: "That pin is far from the town. Check it's latitude first, then longitude, e.g. -21.31, -46.73.",
  BAD_BLOCK: "Only pick-ups, stops and drop-offs are edited here.",
  MULTI_DAY_MOVES_IN_EDIT: "Change this one's days and times in Edit.",
  NOT_A_VISIT: "Only meetings have their times set here.",
  ENDS_BEFORE_START: "Ends before it starts.",
  BAD_TIMES: "The end time must be after the start time.",
  DRIVE_IS_CALCULATED: "Drives are calculated from the plan and can't be deleted.",
  PLACES_FAILED: "Google search isn't answering. Try again in a minute.",
  EMPTY_TITLE: "Give the trip a name.",
  LONG_TITLE: "Keep the name under 120 characters.",
  KEY_MISMATCH: "Type the trip key to confirm.",
  TRIP_HAS_MONEY: "This trip has expenses or driver costs recorded. Remove them before deleting the trip.",
  TRIP_HAS_NO_START: "Set where the trip starts before planning the route.",
  NOT_A_COMPANY_VISIT: "Notes are only for company visits.",
  SIGN_IN_FOR_NOTES: "Sign in to write notes.",
  EMPTY_NOTE: "Write something, or add a photo or a recording.",
  NOTE_TOO_LONG: "Keep a note under 20,000 characters.",
  NOT_NOTE_AUTHOR: "Only the author can change this note.",
  NOTE_CHANGED_ELSEWHERE: "This note was changed on another device.",
  NOTE_NOT_FOUND: "That note is no longer there. Reload the page.",
  TOO_MANY_PHOTOS: "Up to 10 photos per note.",
  BAD_PHOTO_SIZE: "That photo's size couldn't be read. Try another photo.",
  TOO_MANY_RECORDINGS: "This note has 5 hours of recordings. Start a new note to record more.",
  BAD_RECORDING: "That recording can't be saved. Try again.",
  NOT_THIS_PERSON: "This recording was made by someone else on this phone. It uploads when they sign in.",
  NOT_A_PHOTO: "That file isn't a photo this browser can open.",
  NO_FIGURES: "Give arabica, conilon or both.",
  BAD_FIGURES: "Figures are million bags, between 0 and 150.",
  BAD_CROP: "Pick this crop or the next.",
  // addCropEstimateAction fills in {company}.
  NO_ESTIMATE_SOURCE: "{company} isn't an estimate source in sys yet. The figures stay in this note.",
  ALREADY_ADDED: "Already added. Correct it in sys.",
  FUTURE_VISIT: "Add the estimate on the day of the visit or after.",
};

export async function attempt<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const value = await fn();
    return value === undefined ? { ok: true } : { ok: true, value };
  } catch (error) {
    const code = (error as Error).message;
    if (!MESSAGES[code]) console.error("Trip action failed", error);
    return { ok: false, error: MESSAGES[code] ?? UNEXPECTED };
  }
}

export async function tripForKey(key: string) {
  const resolved = await resolveTripKey(key);
  if (!resolved) throw new Error("TRIP_NOT_FOUND");
  return resolved;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Adds a plan item and gives its id. With an `id` from the browser, sending the same one again adds nothing: a phone
 * that lost the answer tries again (lib/plan-edits).
 */
export async function insertItem(row: Record<string, unknown> & { trip_id: string }, id?: string): Promise<string> {
  if (id !== undefined && !UUID.test(id)) throw new Error("BAD_ITEM_ID");
  const admin = createAdminClient();
  const already = async () => {
    const { data } = await admin.from("trip_plan_items").select("id, trip_id").eq("id", id).maybeSingle();
    if (data && data.trip_id !== row.trip_id) throw new Error("BAD_ITEM_ID");
    return data !== null;
  };
  if (id && (await already())) return id;
  const { data, error } = await admin.from("trip_plan_items").insert(id ? { ...row, id } : row).select("id").single();
  if (!error && data) return data.id as string;
  // The first sending got in between the look and the insert.
  if (id && (await already())) return id;
  throw new Error(error?.message ?? "Could not add it");
}

export const snap15 = (min: number) => Math.min(23 * 60 + 45, Math.max(0, Math.round(min / 15) * 15));

export async function touchPlan(tripId: string) {
  await createAdminClient().from("trips").update({ plan_updated_at: new Date().toISOString() }).eq("id", tripId);
}

export async function revalidateTrip(tripId: string) {
  const { data } = await createAdminClient().from("trips").select("access_code").eq("id", tripId).maybeSingle();
  if (data) revalidatePath(`/trips/${data.access_code}`, "layout");
}

/** Where and when a new block goes: a right-click slot, or right after another block. */
export async function resolveAt(
  tripId: string,
  at: BlockAt,
  point: { lat: number; lng: number } | null,
  lengthMin: number,
): Promise<{ day: string; groupId: string; start: number; end: number }> {
  const admin = createAdminClient();
  if ("afterItemId" in at) {
    const { data: prev } = await admin
      .from("trip_plan_items")
      .select("id, trip_id, group_id, day, end_day, starts_at, ends_at, lat, lng, to_place")
      .eq("id", at.afterItemId)
      .eq("trip_id", tripId)
      .single();
    if (!prev) throw new Error("ITEM_NOT_FOUND");
    const prevEnd = timeToMin(prev.ends_at) ?? timeToMin(prev.starts_at) ?? 0;
    // A flight or train lands at its To, on its last day.
    const landed = toPlace(prev.to_place);
    const prevPoint = landed ? { lat: landed.lat, lng: landed.lng } : typeof prev.lat === "number" && typeof prev.lng === "number" ? { lat: prev.lat, lng: prev.lng } : null;
    const arrive = prevPoint && point ? arrivalMin(prevEnd, (await getLeg(prevPoint, point)).durationS) : Math.ceil(prevEnd / 5) * 5;
    const start = Math.min(LATEST_START_MIN, arrive);
    return { day: prev.end_day ?? prev.day, groupId: prev.group_id, start, end: Math.min(1439, start + lengthMin) };
  }
  const { data: dates } = await admin.from("trips").select("start_date, end_date").eq("id", tripId).single();
  if (!dates || at.day < dates.start_date || at.day > dates.end_date) throw new Error("DAY_OUT_OF_RANGE");
  const start = snap15(at.startMin);
  return { day: at.day, groupId: await ensureGroupId(tripId), start, end: Math.min(1439, start + lengthMin) };
}

const toJson = (p: Place) => ({ label: p.label, lat: p.lat, lng: p.lng, town: p.town ?? null, placeId: p.placeId ?? null });

/** After a pickup or drop-off changes, the trip's start/end follow it (never cleared). */
export async function mirrorTripEnds(tripId: string, groupId: string): Promise<void> {
  const view = await loadTripView(tripId, { kind: "public" });
  const { startPlace, endPlace } = mirrorUpdates(blocksOfGroup(view.items, groupId));
  const patch: Record<string, unknown> = {};
  if (startPlace) patch.start_place = toJson(startPlace);
  if (endPlace) patch.end_place = toJson(endPlace);
  if (Object.keys(patch).length) await createAdminClient().from("trips").update(patch).eq("id", tripId);
}
