import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { readerFor } from "@/lib/notes/access";
import { draftOwnerOf } from "@/lib/notes/draft-owner";
import { meetingNotesFor, notesForItems } from "@/lib/notes/load";
import { canWriteAt, placeFor, type NotePlace } from "@/lib/notes/place";

// The notes at one anchor (a visit, or a trip's day of meeting notes) that the viewer may read, whether they may add
// one, and whose drafts the composer keeps on this device (an opaque id: the calendar's popover gets it here).
// VisitNotes reloads from here after every change, on the calendar and on the trip page.
export async function GET(request: NextRequest) {
  try {
    const reader = await readerFor(await getViewer());
    if (!reader) return NextResponse.json({ error: "Sign in to see notes" }, { status: 401 });

    const itemId = request.nextUrl.searchParams.get("itemId");
    if (!itemId) return NextResponse.json({ error: "Which visit?" }, { status: 400 });

    // A visit that isn't a company visit still answers, with no notes and no writing (as before anchors).
    let place: NotePlace | null;
    try {
      place = await placeFor(itemId);
    } catch (e) {
      if (!(e instanceof Error) || (e.message !== "ITEM_NOT_FOUND" && e.message !== "NOT_A_COMPANY_VISIT")) throw e;
      if (e.message === "ITEM_NOT_FOUND") return NextResponse.json({ error: "Visit not found" }, { status: 404 });
      place = null;
    }
    // A client asking about a trip they can't see learns nothing, not even that the visit exists.
    const tripId = place?.tripId ?? (await tripOfItem(itemId));
    if (tripId === null || (reader.kind === "client" && !reader.tripIds.includes(tripId))) {
      return NextResponse.json({ error: "Visit not found" }, { status: 404 });
    }

    // Notes written while the item was a company visit still show.
    const notes = !place
      ? ((await notesForItems([itemId], reader))[itemId] ?? [])
      : place.kind === "visit"
        ? ((await notesForItems([place.itemId], reader))[place.itemId] ?? [])
        : ((await meetingNotesFor(place.tripId, reader, place.day))[itemId] ?? []);
    const canWrite = place !== null && canWriteAt(reader, place);
    return NextResponse.json({ notes, canWrite, draftOwner: draftOwnerOf(reader) });
  } catch (e) {
    console.error("Visit notes failed", e);
    return NextResponse.json({ error: "Could not load notes" }, { status: 500 });
  }
}

/** The trip of a plan item that isn't a company visit, or null. */
async function tripOfItem(itemId: string): Promise<string | null> {
  const { data, error } = await createAdminClient().from("trip_plan_items").select("trip_id").eq("id", itemId).maybeSingle();
  if (error) throw new Error(`Item read failed: ${error.message}`);
  return data?.trip_id ?? null;
}
