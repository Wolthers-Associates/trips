// Browser only, client-safe. The composer's text kept on the phone, so a reload (Android discarding the tab when
// the camera opens, iOS evicting a background tab) doesn't lose it. Not offline mode: nothing is queued or sent.
// Drafts are kept per person (an opaque owner id from the server), so on a shared phone the next person to sign
// in never gets someone else's; with no owner nothing is kept. Sign-out clears them all.
// Storage can throw (private mode, quota, blocked): every call is guarded, and then there is simply no draft.
import { cleanDoc } from "./doc";
import { templateById } from "./templates";
import type { NoteDoc } from "./types";

export interface NoteDraft {
  doc: NoteDoc;
  template: string | null;
}

const PREFIX = "trips:note-draft:";
const CHANGED = "trips:note-drafts-changed";

/** Whose drafts: the server's draftOwnerOf. A key is null without one, and a null key keeps nothing. */
type Owner = string | null | undefined;
type Key = string | null;

/** A note not saved yet, on one visit. */
export const newNoteDraftKey = (owner: Owner, itemId: string): Key => (owner ? `${PREFIX}${owner}:new:${itemId}` : null);
/** Changes to a saved note (including one first saved for its photos). */
export const editDraftKey = (owner: Owner, noteId: string): Key => (owner ? `${PREFIX}${owner}:edit:${noteId}` : null);

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function changed() {
  try {
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    // No window: nobody to tell.
  }
}

export function readDraft(key: Key): NoteDraft | null {
  if (!key) return null;
  try {
    const raw = storage()?.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { doc, template } = parsed as { doc?: unknown; template?: unknown };
    // Only what the editor could have written comes back.
    const clean = cleanDoc(doc);
    if (!clean) return null;
    return { doc: clean, template: typeof template === "string" && templateById(template) ? template : null };
  } catch {
    return null;
  }
}

export const hasDraft = (key: Key) => readDraft(key) !== null;

export function writeDraft(key: Key, draft: NoteDraft): void {
  if (!key) return;
  try {
    const s = storage();
    if (!s) return;
    const had = s.getItem(key) !== null;
    s.setItem(key, JSON.stringify(draft));
    // Subscribers care whether there is a draft, not about each keystroke.
    if (!had) changed();
  } catch {
    // Full or blocked: no draft.
  }
}

export function removeDraft(key: Key): void {
  if (!key) return;
  try {
    const s = storage();
    if (s?.getItem(key) === null) return;
    s?.removeItem(key);
    changed();
  } catch {
    // Blocked: nothing was kept anyway.
  }
}

/** Every draft on this browser, everyone's: on sign-out, before the request goes. */
export function clearAllDrafts(): void {
  try {
    const s = storage();
    if (!s) return;
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const key = s.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    keys.forEach((key) => s.removeItem(key));
    if (keys.length) changed();
  } catch {
    // Blocked: nothing could have been kept.
  }
}

/** Calls back when a draft appears or is removed, in this tab or another. */
export function subscribeDrafts(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}
