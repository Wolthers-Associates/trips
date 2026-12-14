import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { canWriteMeetings, canWriteOnTrip, type NoteReader } from "./access";
import { parseAnchor } from "./anchor";
import { UUID_RE } from "./ids";
import type { NoteDoc } from "./types";

// Where a note is written, from its anchor (anchor.ts): a company visit, or a trip's day of meeting notes. The save,
// the recordings, the live transcript and the list all start here, so a meeting note gets every one of them.

export type NotePlace =
  | {
      kind: "visit";
      itemId: string;
      tripId: string;
      companyId: string;
      day: string;
      title: string;
    }
  | { kind: "meeting"; tripId: string; day: string };

/** Where an anchor points. Throws ITEM_NOT_FOUND (nothing there, or not an anchor) or NOT_A_COMPANY_VISIT. */
export async function placeFor(anchor: unknown): Promise<NotePlace> {
  const a = parseAnchor(anchor);
  if (!a) throw new Error("ITEM_NOT_FOUND");
  const admin = createAdminClient();
  if (a.kind === "visit") {
    const { data: item, error } = await admin
      .from("trip_plan_items")
      .select("id, trip_id, kind, company_id, day, title")
      .eq("id", a.itemId)
      .maybeSingle();
    if (error) throw new Error(`Item read failed: ${error.message}`);
    if (!item) throw new Error("ITEM_NOT_FOUND");
    if (item.kind !== "visit" || !item.company_id)
      throw new Error("NOT_A_COMPANY_VISIT");
    return {
      kind: "visit",
      itemId: item.id,
      tripId: item.trip_id,
      companyId: item.company_id,
      day: item.day,
      title: item.title,
    };
  }
  const { data: trip, error } = await admin
    .from("trips")
    .select("id")
    .eq("id", a.tripId)
    .maybeSingle();
  if (error) throw new Error(`Trip read failed: ${error.message}`);
  if (!trip) throw new Error("ITEM_NOT_FOUND");
  return { kind: "meeting", tripId: a.tripId, day: a.day };
}

/** Whether this reader may write a note here: on a visit, anyone on the trip; meeting notes, staff. */
export function canWriteAt(r: NoteReader, place: NotePlace): boolean {
  return place.kind === "visit"
    ? canWriteOnTrip(r, place.tripId)
    : canWriteMeetings(r);
}

/** Whether a note on the server is one written here. */
export function isAt(
  note: {
    plan_item_id: string | null;
    trip_id: string | null;
    kind?: string | null;
    visit_day?: string | null;
  },
  place: NotePlace,
): boolean {
  if (place.kind === "visit") return note.plan_item_id === place.itemId;
  return (
    note.kind === "meeting" &&
    note.trip_id === place.tripId &&
    note.visit_day === place.day
  );
}

/** The columns isAt and the access rules read, for a select. */
export const PLACE_COLUMNS =
  "id, kind, trip_id, plan_item_id, visit_day, author_profile_id, author_email";

const MAX_TITLE = 120;

/** A meeting note's title and company as sent: the title trimmed and capped, the company a UUID or none. */
export function meetingFields(input: unknown): {
  title: string;
  companyId: string | null;
} {
  const m = (input ?? {}) as { title?: unknown; companyId?: unknown };
  const title =
    typeof m.title === "string"
      ? m.title.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE)
      : "";
  const companyId =
    typeof m.companyId === "string" && UUID_RE.test(m.companyId)
      ? m.companyId
      : null;
  return { title, companyId };
}

/** The company if sys still has it, else none: a company gone from sys never stops the note's text being saved. */
export async function knownCompany(
  companyId: string | null,
): Promise<string | null> {
  if (!companyId) return null;
  const { data, error } = await createAdminClient()
    .from("companies")
    .select("id")
    .eq("id", companyId)
    .maybeSingle();
  if (error) throw new Error(`Company read failed: ${error.message}`);
  return data ? companyId : null;
}

/** The insert for a new note at this place. Returns the note's id and the updated_at it was saved with. */
export async function insertNoteAt(
  place: NotePlace,
  reader: NoteReader,
  fields: {
    id?: string;
    content: NoteDoc;
    text: string;
    template: string | null;
    /** A visit note: share with the host. A meeting note: everyone on the trip reads it (off: Wolthers only). */
    share: boolean;
    /** A meeting note's title and company; ignored on a visit. */
    meeting?: { title: string; companyId: string | null };
  },
): Promise<{ id: string; updatedAt: string }> {
  // Written, not left to the column default, so the one the device is told is the one stored.
  const updatedAt = new Date().toISOString();
  const where =
    place.kind === "visit"
      ? {
          company_id: place.companyId,
          trip_id: place.tripId,
          plan_item_id: place.itemId,
          visit_day: place.day,
          visit_title: place.title,
          share_with_host: fields.share,
        }
      : {
          kind: "meeting",
          audience: fields.share ? "trip" : "staff",
          company_id: fields.meeting?.companyId ?? null,
          trip_id: place.tripId,
          plan_item_id: null,
          visit_day: place.day,
          visit_title: fields.meeting?.title ?? "",
          share_with_host: false,
        };
  const { data: created, error } = await createAdminClient()
    .from("company_visit_notes")
    .insert({
      ...(fields.id ? { id: fields.id } : {}),
      ...where,
      content: fields.content,
      body_text: fields.text,
      template: fields.template,
      author_profile_id: reader.kind === "staff" ? reader.profileId : null,
      author_email: reader.kind === "client" ? reader.email : null,
      author_name: reader.name,
      updated_at: updatedAt,
    })
    .select("id")
    .single();
  if (error || !created)
    throw new Error(`Note insert failed: ${error?.message ?? "no row"}`);
  return { id: created.id as string, updatedAt };
}
