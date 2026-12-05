import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEditNote, isAuthor, readerFor } from "@/lib/notes/access";
import { downloadPhoto } from "@/lib/notes/photos";
import { transcribePhoto } from "@/lib/notes/transcribe";

export const maxDuration = 60;

const isJpeg = (b: Uint8Array) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

// Types up one stored photo with Claude and saves the text. Called after each upload and on "Try again".
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const reader = await readerFor(await getViewer());
    if (!reader) return NextResponse.json({ error: "Sign in to continue" }, { status: 401 });

    const admin = createAdminClient();
    const { data: photo, error: photoError } = await admin
      .from("company_visit_note_photos")
      .select("id, note_id, storage_path")
      .eq("id", id)
      .maybeSingle();
    if (photoError) throw new Error(photoError.message);
    if (!photo) return NextResponse.json({ error: "Photo not found" }, { status: 404 });

    const { data: note, error: noteError } = await admin
      .from("company_visit_notes")
      .select("id, trip_id, author_profile_id, author_email")
      .eq("id", photo.note_id)
      .maybeSingle();
    if (noteError) throw new Error(noteError.message);
    if (!note) return NextResponse.json({ error: "Photo not found" }, { status: 404 });

    const allowed = reader.kind === "staff" || (isAuthor(reader, note) && canEditNote(reader, note));
    if (!allowed) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

    let result: Awaited<ReturnType<typeof transcribePhoto>> = { status: "failed" };
    try {
      const bytes = await downloadPhoto(photo.storage_path as string);
      if (isJpeg(bytes)) result = await transcribePhoto(bytes);
      else console.error("Photo reading: stored photo is not a JPEG", id);
    } catch (e) {
      console.error("Photo reading: download failed", e instanceof Error ? e.message : e);
    }

    const transcript = result.status === "done" ? result.text : null;
    const { error: saveError } = await admin
      .from("company_visit_note_photos")
      .update({ transcript, transcript_status: result.status })
      .eq("id", id);
    if (saveError) throw new Error(saveError.message);
    return NextResponse.json({ status: result.status, transcript });
  } catch (e) {
    console.error("Photo read route failed", e);
    return NextResponse.json({ error: "Could not read the photo" }, { status: 500 });
  }
}
