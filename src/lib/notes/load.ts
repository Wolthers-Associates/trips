import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { canDeleteNote, canEditNote, canReadNote, isAuthor, type NoteReader } from "./access";
import { signPhotoUrls, thumbPathOf } from "./photos";
import { signAudioUrls } from "./recordings";
import { companyDisplayName } from "@/lib/companies/display";
import { meetingAnchor } from "./anchor";
import { cleanDoc, EMPTY_DOC } from "./doc";
import type { NotePhoto, NoteRecording, TranscriptStatus, VisitNote } from "./types";

type CropEstimate = NonNullable<VisitNote["cropEstimate"]>;

const NOTE_COLUMNS =
  "id, kind, audience, plan_item_id, company_id, trip_id, visit_day, visit_title, content, body_text, template, share_with_host, author_profile_id, author_email, author_name, created_at, updated_at, crop_estimate_id";

/** The notes on these visits that this reader may see, newest first, keyed by plan item id. */
export async function notesForItems(itemIds: string[], reader: NoteReader): Promise<Record<string, VisitNote[]>> {
  if (itemIds.length === 0) return {};
  const { data, error } = await createAdminClient()
    .from("company_visit_notes")
    .select(NOTE_COLUMNS)
    .in("plan_item_id", itemIds)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Notes read failed: ${error.message}`);
  const out: Record<string, VisitNote[]> = {};
  for (const { row, note } of await buildNotes((data ?? []) as Row[], reader)) {
    if (row.plan_item_id) (out[row.plan_item_id] ??= []).push(note);
  }
  return out;
}

/** A trip's meeting notes (on one day, or all) that this reader may see, newest first, keyed by their day's anchor. */
export async function meetingNotesFor(tripId: string, reader: NoteReader, day?: string): Promise<Record<string, VisitNote[]>> {
  let query = createAdminClient().from("company_visit_notes").select(NOTE_COLUMNS).eq("trip_id", tripId).eq("kind", "meeting");
  if (day) query = query.eq("visit_day", day);
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) throw new Error(`Meeting notes read failed: ${error.message}`);
  const out: Record<string, VisitNote[]> = {};
  for (const { row, note } of await buildNotes((data ?? []) as Row[], reader)) (out[meetingAnchor(tripId, row.visit_day)] ??= []).push(note);
  return out;
}

interface Row {
  id: string;
  kind?: string | null;
  audience?: string | null;
  plan_item_id: string | null;
  company_id: string | null;
  trip_id: string | null;
  visit_day: string;
  visit_title: string | null;
  content: unknown;
  body_text: string;
  template: string | null;
  share_with_host: boolean;
  author_profile_id: string | null;
  author_email: string | null;
  author_name: string;
  created_at: string;
  updated_at: string;
  crop_estimate_id: string | null;
}

/** The rows this reader may see, newest first, each with what the page shows of it: its photos, recordings, links. */
async function buildNotes(data: Row[], reader: NoteReader): Promise<{ row: Row; note: VisitNote }[]> {
  const admin = createAdminClient();
  const rows = data
    .filter((n) => canReadNote(reader, n))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  if (rows.length === 0) return [];

  const { data: photoRows, error: photoError } = await admin
    .from("company_visit_note_photos")
    .select("id, note_id, storage_path, width, height, sort, transcript, transcript_status, created_at")
    .in("note_id", rows.map((n) => n.id))
    .order("sort", { ascending: true });
  if (photoError) throw new Error(`Note photos read failed: ${photoError.message}`);

  // Each photo and its thumbnail, signed in one call (signing downloads nothing). A thumbnail that isn't stored
  // comes back unsigned, and the card shows the photo. A Storage outage must not take the notes down: photos just
  // show no link.
  let urls = new Map<string, string>();
  try {
    const paths = (photoRows ?? []).map((p) => p.storage_path as string).filter(Boolean);
    urls = await signPhotoUrls([...paths, ...paths.map(thumbPathOf)]);
  } catch (e) {
    console.error("Photo links:", e instanceof Error ? e.message : e);
  }
  // A read that was killed mid-way leaves "pending" for ever; after 2 minutes it counts as failed so "Try again" shows.
  const staleBefore = Date.now() - 2 * 60_000;
  const statusOf = (p: { transcript_status: unknown; created_at?: string | null }): TranscriptStatus =>
    p.transcript_status === "pending" && p.created_at && new Date(p.created_at).getTime() < staleBefore
      ? "failed"
      : (p.transcript_status as TranscriptStatus);
  const photosOf = new Map<string, NotePhoto[]>();
  for (const p of [...(photoRows ?? [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))) {
    const list = photosOf.get(p.note_id) ?? [];
    list.push({
      id: p.id,
      url: urls.get(p.storage_path as string) ?? null,
      thumbUrl: p.storage_path ? (urls.get(thumbPathOf(p.storage_path as string)) ?? null) : null,
      width: p.width ?? null,
      height: p.height ?? null,
      transcript: p.transcript ?? null,
      status: statusOf(p),
    });
    photosOf.set(p.note_id, list);
  }

  const { data: recordingRows, error: recordingError } = await admin
    .from("company_visit_note_recordings")
    .select("id, note_id, take_id, part, storage_path, mime_type, duration_ms, recorded_at, transcript, transcript_status, created_at, transcribe_started_at")
    .in("note_id", rows.map((n) => n.id))
    .order("recorded_at", { ascending: true });
  if (recordingError) throw new Error(`Note recordings read failed: ${recordingError.message}`);

  // As for photos, a Storage outage only costs the links. A part not in Storage yet (still uploading from the phone)
  // is left out by signing and shows a null url.
  let audioUrls = new Map<string, string>();
  try {
    audioUrls = await signAudioUrls((recordingRows ?? []).map((r) => r.storage_path as string).filter(Boolean));
  } catch (e) {
    console.error("Recording links:", e instanceof Error ? e.message : e);
  }
  // A typing-up that was killed mid-way leaves "pending" for ever; 10 minutes after it started it counts as failed so
  // "Try again" shows. A row is reused when an upload is tried again (weak signal), so its age alone says nothing:
  // the clock runs from when the typing-up started, or from the row's making if it never did.
  const recordingStaleBefore = Date.now() - 10 * 60_000;
  const recordingStale = (r: { transcribe_started_at?: string | null; created_at?: string | null }) => {
    const since = r.transcribe_started_at ?? r.created_at;
    return Boolean(since) && new Date(since as string).getTime() < recordingStaleBefore;
  };
  const recordingsOf = new Map<string, NoteRecording[]>();
  for (const r of [...(recordingRows ?? [])].sort((a, b) => (a.recorded_at < b.recorded_at ? -1 : a.recorded_at > b.recorded_at ? 1 : 0))) {
    const list = recordingsOf.get(r.note_id) ?? [];
    list.push({
      id: r.id,
      takeId: r.take_id,
      part: r.part,
      url: audioUrls.get(r.storage_path as string) ?? null,
      mimeType: r.mime_type,
      durationMs: r.duration_ms ?? null,
      recordedAt: r.recorded_at,
      transcript: r.transcript ?? null,
      status: r.transcript_status === "pending" && recordingStale(r) ? "failed" : (r.transcript_status as TranscriptStatus),
    });
    recordingsOf.set(r.note_id, list);
  }

  // sys's crop estimates are internal: only staff get the one a note sent.
  const estimates =
    reader.kind === "staff" ? await estimatesFor(rows.flatMap((n) => (n.crop_estimate_id ? [n.crop_estimate_id] : []))) : new Map<string, CropEstimate>();
  const companies = await companyNames(rows.flatMap((n) => (n.kind === "meeting" && n.company_id ? [n.company_id] : [])));

  return rows.map((n) => {
    const meeting = n.kind === "meeting";
    const note: VisitNote = {
      id: n.id,
      kind: meeting ? "meeting" : "visit",
      planItemId: n.plan_item_id ?? null,
      companyId: n.company_id ?? null,
      meeting: meeting
        ? { title: n.visit_title ?? "", companyId: n.company_id ?? null, companyName: n.company_id ? (companies.get(n.company_id) ?? null) : null }
        : null,
      content: cleanDoc(n.content) ?? EMPTY_DOC,
      text: n.body_text,
      template: n.template ?? null,
      // A meeting note's flag is who reads it: on, everyone on the trip. Its share_with_host stays false.
      shareWithHost: meeting ? n.audience === "trip" : n.share_with_host,
      authorName: n.author_name,
      mine: isAuthor(reader, n),
      canEdit: canEditNote(reader, n),
      canDelete: canDeleteNote(reader, n),
      createdAt: n.created_at,
      updatedAt: n.updated_at,
      photos: photosOf.get(n.id) ?? [],
      recordings: recordingsOf.get(n.id) ?? [],
      cropEstimate: (n.crop_estimate_id && estimates.get(n.crop_estimate_id)) || null,
    };
    return { row: n, note };
  });
}

/** Companies' names as the planner shows them, by id, read in one query. */
async function companyNames(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await createAdminClient().from("companies").select("id, name, fantasy_name").in("id", [...new Set(ids)]);
  if (error) throw new Error(`Companies read failed: ${error.message}`);
  return new Map((data ?? []).map((c) => [c.id as string, companyDisplayName(c.name, c.fantasy_name) || (c.name as string)]));
}

/** The sys estimates these notes sent, by id, read in one query. */
async function estimatesFor(ids: string[]): Promise<Map<string, CropEstimate>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await createAdminClient().from("bi_crop_estimates").select("id, crop, arabica, conilon, created_at").in("id", ids);
  if (error) throw new Error(`Crop estimates read failed: ${error.message}`);
  // numeric columns may come back as strings.
  const bags = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return new Map((data ?? []).map((e) => [e.id as string, { crop: e.crop, arabica: bags(e.arabica), conilon: bags(e.conilon), addedAt: e.created_at }]));
}
