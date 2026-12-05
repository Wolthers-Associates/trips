// Server only: readerFor calls clientAccess, which uses the admin client.
import { clientAccess, normaliseEmail } from "@/lib/auth/client-access";
import type { Viewer } from "@/lib/auth/viewer";

export type NoteReader =
  | { kind: "staff"; profileId: string; name: string }
  | { kind: "client"; email: string; name: string; tripIds: string[]; companyIds: string[] };

interface ReadFields {
  trip_id: string | null;
  company_id: string;
  share_with_host: boolean;
  author_email: string | null;
}
interface AuthorFields {
  author_profile_id: string | null;
  author_email: string | null;
}

/** Null for the public, and for a client who is on no trip. */
export async function readerFor(viewer: Viewer): Promise<NoteReader | null> {
  if (viewer.kind === "staff") return { kind: "staff", profileId: viewer.profileId, name: viewer.name };
  if (viewer.kind !== "client") return null;
  const access = await clientAccess(viewer.email);
  if (!access) return null;
  return {
    kind: "client",
    email: normaliseEmail(viewer.email),
    name: access.name,
    tripIds: access.tripIds,
    companyIds: access.companyIds,
  };
}

export function canWriteOnTrip(r: NoteReader, tripId: string): boolean {
  return r.kind === "staff" || r.tripIds.includes(tripId);
}

export function isAuthor(r: NoteReader, n: AuthorFields): boolean {
  if (r.kind === "staff") return n.author_profile_id !== null && n.author_profile_id === r.profileId;
  return n.author_email !== null && normaliseEmail(n.author_email) === r.email;
}

export function canReadNote(r: NoteReader, n: ReadFields): boolean {
  if (r.kind === "staff") return true;
  // Every client read needs a trip they can see; a note with no trip is staff-only.
  if (n.trip_id === null || !r.tripIds.includes(n.trip_id)) return false;
  if (r.companyIds.includes(n.company_id)) {
    // The host, not an attendee: only what was shared with them, and their own.
    return n.share_with_host || (n.author_email !== null && normaliseEmail(n.author_email) === r.email);
  }
  return true;
}

export function canEditNote(r: NoteReader, n: AuthorFields & { trip_id: string | null }): boolean {
  if (!isAuthor(r, n)) return false;
  if (r.kind === "staff") return true;
  return n.trip_id !== null && canWriteOnTrip(r, n.trip_id);
}

export function canDeleteNote(r: NoteReader, n: AuthorFields & { trip_id: string | null }): boolean {
  return r.kind === "staff" || canEditNote(r, n);
}
