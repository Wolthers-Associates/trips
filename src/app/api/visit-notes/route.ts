import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { canWriteOnTrip, readerFor } from "@/lib/notes/access";
import { draftOwnerOf } from "@/lib/notes/draft-owner";
import { notesForItems } from "@/lib/notes/load";

// The notes on one visit that the viewer may read, whether they may add one, and whose drafts the composer keeps
// on this device (an opaque id: the calendar's popover gets it here).
// VisitNotes reloads from here after every change, on the calendar and on the trip page.
export async function GET(request: NextRequest) {
  try {
    const reader = await readerFor(await getViewer());
    if (!reader) return NextResponse.json({ error: "Sign in to see notes" }, { status: 401 });

    const itemId = request.nextUrl.searchParams.get("itemId");
    if (!itemId) return NextResponse.json({ error: "Which visit?" }, { status: 400 });

    const { data: item, error } = await createAdminClient()
      .from("trip_plan_items")
      .select("id, trip_id, kind, company_id")
      .eq("id", itemId)
      .maybeSingle();
    if (error) throw new Error(`Item read failed: ${error.message}`);
    // A client asking about a trip they can't see learns nothing, not even that the visit exists.
    if (!item || (reader.kind === "client" && !reader.tripIds.includes(item.trip_id))) {
      return NextResponse.json({ error: "Visit not found" }, { status: 404 });
    }

    const notes = (await notesForItems([itemId], reader))[itemId] ?? [];
    const canWrite = item.kind === "visit" && !!item.company_id && canWriteOnTrip(reader, item.trip_id);
    return NextResponse.json({ notes, canWrite, draftOwner: draftOwnerOf(reader) });
  } catch (e) {
    console.error("Visit notes failed", e);
    return NextResponse.json({ error: "Could not load notes" }, { status: 500 });
  }
}
