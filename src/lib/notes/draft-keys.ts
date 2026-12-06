// Browser only, client-safe, and light: the draft keys and sign-out's clearing, without the document checks
// (drafts.ts), so the account menu on every page doesn't carry the note templates.

const PREFIX = "trips:note-draft:";
export const DRAFTS_CHANGED = "trips:note-drafts-changed";

/** Whose drafts: the server's draftOwnerOf. A key is null without one, and a null key keeps nothing. */
type Owner = string | null | undefined;

/** A note not saved yet, on one visit. */
export const newNoteDraftKey = (owner: Owner, itemId: string): string | null => (owner ? `${PREFIX}${owner}:new:${itemId}` : null);
/** Changes to a saved note (including one first saved for its photos). */
export const editDraftKey = (owner: Owner, noteId: string): string | null => (owner ? `${PREFIX}${owner}:edit:${noteId}` : null);

/** localStorage, or null where it can't be reached (no window, or blocked). */
export function draftStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function draftsChanged() {
  try {
    window.dispatchEvent(new Event(DRAFTS_CHANGED));
  } catch {
    // No window: nobody to tell.
  }
}

/** Every draft on this browser, everyone's: on sign-out, before the request goes. */
export function clearAllDrafts(): void {
  try {
    const s = draftStorage();
    if (!s) return;
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const key = s.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    keys.forEach((key) => s.removeItem(key));
    if (keys.length) draftsChanged();
  } catch {
    // Blocked: nothing could have been kept.
  }
}

