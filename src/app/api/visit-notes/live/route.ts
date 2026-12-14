import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { readerFor } from "@/lib/notes/access";
import { baseAudioType } from "@/lib/notes/audio-format";
import { BEFORE_LINES, MAX_LIVE_BYTES, MAX_SECTION, SUGGESTED_POINTS, stringList } from "@/lib/notes/live";
import { transcribeLive } from "@/lib/notes/live-transcribe";
import { canWriteAt, placeFor, type NotePlace } from "@/lib/notes/place";

export const maxDuration = 60;

// Types up one live slice of a recording (15 seconds), with English, and picks out what is worth noting under the
// note's sections. For anyone who may write a note at the anchor (a visit, or a trip's day of meeting notes). Nothing is stored: the slice is the browser's, and
// the recording's parts are typed up properly after they upload.
export async function POST(request: NextRequest) {
  try {
    const reader = await readerFor(await getViewer());
    if (!reader) return NextResponse.json({ error: "Sign in to continue" }, { status: 401 });

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: "Nothing to type up" }, { status: 400 });
    }
    const itemId = form.get("itemId");
    const audio = form.get("audio");
    if (typeof itemId !== "string" || !itemId) return NextResponse.json({ error: "Which visit?" }, { status: 400 });
    if (!(audio instanceof Blob) || audio.size === 0) return NextResponse.json({ error: "Nothing to type up" }, { status: 400 });
    if (audio.size > MAX_LIVE_BYTES) return NextResponse.json({ error: "Too long to type up live" }, { status: 413 });
    if (!baseAudioType(audio.type)) return NextResponse.json({ error: "Not a recording this can read" }, { status: 415 });

    let place: NotePlace;
    try {
      place = await placeFor(itemId);
    } catch (e) {
      if (e instanceof Error && e.message === "ITEM_NOT_FOUND") return NextResponse.json({ error: "Visit not found" }, { status: 404 });
      if (e instanceof Error && e.message === "NOT_A_COMPANY_VISIT") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
      throw e;
    }
    // As GET /api/visit-notes: a client asking about a trip they can't see learns nothing.
    if (reader.kind === "client" && !reader.tripIds.includes(place.tripId)) return NextResponse.json({ error: "Visit not found" }, { status: 404 });
    if (!canWriteAt(reader, place)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

    const result = await transcribeLive(new Uint8Array(await audio.arrayBuffer()), audio.type, {
      sections: stringList(form.get("sections"), 30, MAX_SECTION),
      before: stringList(form.get("before"), BEFORE_LINES, 1_000),
      suggested: stringList(form.get("suggested"), SUGGESTED_POINTS, 280),
    });
    if (result.status === "failed") return NextResponse.json({ error: "Couldn't type up this part" }, { status: 502 });
    return NextResponse.json(result.reply);
  } catch (e) {
    console.error("Live transcript route failed", e);
    return NextResponse.json({ error: "Couldn't type up this part" }, { status: 500 });
  }
}
