import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEditNote, isAuthor, readerFor } from "@/lib/notes/access";
import { MAX_TRANSCRIBE_BYTES } from "@/lib/notes/audio-format";
import { downloadAudio } from "@/lib/notes/recordings";
import type { Transcription } from "@/lib/notes/transcribe";
import { transcribeAudio } from "@/lib/notes/transcribe-audio";

export const maxDuration = 300;

// Types up one stored recording part with Gemini and saves the text. Called after each upload and on "Try again".
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const reader = await readerFor(await getViewer());
    if (!reader) return NextResponse.json({ error: "Sign in to continue" }, { status: 401 });

    const admin = createAdminClient();
    const { data: part, error: partError } = await admin
      .from("company_visit_note_recordings")
      .select("id, note_id, storage_path, mime_type")
      .eq("id", id)
      .maybeSingle();
    if (partError) throw new Error(partError.message);
    if (!part) return NextResponse.json({ error: "Recording not found" }, { status: 404 });

    const { data: note, error: noteError } = await admin
      .from("company_visit_notes")
      .select("id, trip_id, author_profile_id, author_email")
      .eq("id", part.note_id)
      .maybeSingle();
    if (noteError) throw new Error(noteError.message);
    if (!note) return NextResponse.json({ error: "Recording not found" }, { status: 404 });

    const allowed = reader.kind === "staff" || (isAuthor(reader, note) && canEditNote(reader, note));
    if (!allowed) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

    let result: Transcription = { status: "failed" };
    try {
      const bytes = await downloadAudio(part.storage_path as string);
      if (bytes.length > MAX_TRANSCRIBE_BYTES) console.error("Recording transcript: part too large", id, bytes.length);
      else result = await transcribeAudio(bytes, part.mime_type as string);
    } catch (e) {
      console.error("Recording transcript: download failed", e instanceof Error ? e.message : e);
    }

    const transcript = result.status === "done" ? result.text : null;
    const { error: saveError } = await admin
      .from("company_visit_note_recordings")
      .update({ transcript, transcript_status: result.status })
      .eq("id", id);
    if (saveError) throw new Error(saveError.message);
    return NextResponse.json({ status: result.status, transcript });
  } catch (e) {
    console.error("Recording transcribe route failed", e);
    return NextResponse.json({ error: "Could not type up the recording" }, { status: 500 });
  }
}
