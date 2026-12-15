import "server-only";
import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { readerFor } from "./access";
import { canWriteAt, placeFor, type NotePlace } from "./place";

/**
 * Who may have live text at an anchor: anyone who may write a note there (a visit, or a trip's day of meeting
 * notes). Null when they may; otherwise the answer to give.
 */
export async function refuseLive(itemId: unknown): Promise<NextResponse | null> {
  const reader = await readerFor(await getViewer());
  if (!reader) return NextResponse.json({ error: "Sign in to continue" }, { status: 401 });
  if (typeof itemId !== "string" || !itemId) return NextResponse.json({ error: "Which visit?" }, { status: 400 });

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
  return null;
}
