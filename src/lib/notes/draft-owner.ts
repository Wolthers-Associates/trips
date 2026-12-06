import "server-only";
import { createHash } from "node:crypto";
import type { NoteReader } from "./access";

/**
 * Whose drafts these are, on a shared phone or laptop: 16 hex characters of a SHA-256 of the reader (staff by
 * profile id, a client by normalised email). Opaque, so the email never lands in the browser's storage keys.
 */
export function draftOwnerOf(reader: NoteReader): string {
  const who = reader.kind === "staff" ? `staff:${reader.profileId}` : `client:${reader.email}`;
  return createHash("sha256").update(who).digest("hex").slice(0, 16);
}
