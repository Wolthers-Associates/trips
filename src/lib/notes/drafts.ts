// Browser only, client-safe. What older versions kept in localStorage while a note was being written, so a reload
// doesn't lose it. Nothing writes drafts any more (notes are kept in IndexedDB, note-store.ts); a draft an older
// version left is read, adopted by note-store's adoptDraft, and removed from here.
// Drafts are kept per person (an opaque owner id from the server), so on a shared phone the next person to sign
// in never gets someone else's; with no owner nothing is kept. Sign-out clears them all.
// Storage can throw (private mode, quota, blocked): every call is guarded, and then there is simply no draft.
import { cleanDoc } from "./doc";
import { DRAFTS_CHANGED, draftsChanged, draftStorage } from "./draft-keys";
import { UUID_RE } from "./ids";
import { templateById } from "./templates";
import type { NoteDoc } from "./types";

export { clearAllDrafts, editDraftKey, newNoteDraftKey } from "./draft-keys";

export interface NoteDraft {
  doc: NoteDoc;
  template: string | null;
  /** A new note's id, chosen on the phone when its screen first opened: "Continue your note" keeps it. */
  noteId: string | null;
}

/** Whose drafts: the server's draftOwnerOf. A key is null without one, and a null key keeps nothing. */
type Key = string | null;

export function readDraft(key: Key): NoteDraft | null {
  if (!key) return null;
  try {
    const raw = draftStorage()?.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { doc, template, noteId } = parsed as { doc?: unknown; template?: unknown; noteId?: unknown };
    // Only what the editor could have written comes back, and an id the phone could have made (a draft from
    // before planned ids has none).
    const clean = cleanDoc(doc);
    if (!clean) return null;
    return {
      doc: clean,
      template: typeof template === "string" && templateById(template) ? template : null,
      noteId: typeof noteId === "string" && UUID_RE.test(noteId) ? noteId : null,
    };
  } catch {
    return null;
  }
}

export const hasDraft = (key: Key) => readDraft(key) !== null;

export function removeDraft(key: Key): void {
  if (!key) return;
  try {
    const s = draftStorage();
    if (s?.getItem(key) === null) return;
    s?.removeItem(key);
    draftsChanged();
  } catch {
    // Blocked: nothing was kept anyway.
  }
}

/** Calls back when a draft appears or is removed, in this tab or another. */
export function subscribeDrafts(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(DRAFTS_CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(DRAFTS_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}
