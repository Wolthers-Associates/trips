import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAllDrafts, editDraftKey, hasDraft, newNoteDraftKey, readDraft, removeDraft, subscribeDrafts, writeDraft } from "./drafts";
import type { NoteDoc } from "./types";

const doc = (text: string): NoteDoc => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("note drafts", () => {
  it("are kept per person, and per visit for a new note or per note for an edit", () => {
    expect(newNoteDraftKey("a1b2", "i1")).toBe("trips:note-draft:a1b2:new:i1");
    expect(editDraftKey("a1b2", "n1")).toBe("trips:note-draft:a1b2:edit:n1");
  });

  it("are not kept at all for no one", () => {
    for (const owner of [null, undefined, ""]) {
      expect(newNoteDraftKey(owner, "i1")).toBeNull();
      expect(editDraftKey(owner, "n1")).toBeNull();
    }
    writeDraft(newNoteDraftKey(null, "i1"), { doc: doc("x"), template: null, noteId: null });
    expect(localStorage.length).toBe(0);
    expect(readDraft(null)).toBeNull();
    expect(hasDraft(null)).toBe(false);
    expect(() => removeDraft(null)).not.toThrow();
  });

  it("are all cleared, everyone's, and nothing else", () => {
    writeDraft(newNoteDraftKey("a1b2", "i1"), { doc: doc("x"), template: null, noteId: null });
    writeDraft(editDraftKey("c3d4", "n1"), { doc: doc("y"), template: null, noteId: null });
    localStorage.setItem("trips:theme", "dark");
    const seen = vi.fn();
    const stop = subscribeDrafts(seen);
    clearAllDrafts();
    stop();
    expect(Object.keys({ ...localStorage })).toEqual(["trips:theme"]);
    expect(seen).toHaveBeenCalled();
  });

  it("clears quietly when storage throws", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("SecurityError");
    });
    expect(() => clearAllDrafts()).not.toThrow();
  });

  it("keep a document and its template, and give them back", () => {
    writeDraft(newNoteDraftKey("a1b2", "i1"), { doc: doc("Half a page"), template: "swot", noteId: null });
    expect(hasDraft(newNoteDraftKey("a1b2", "i1"))).toBe(true);
    expect(hasDraft(newNoteDraftKey("a1b2", "i2"))).toBe(false);
    expect(readDraft(newNoteDraftKey("a1b2", "i1"))).toEqual({ doc: doc("Half a page"), template: "swot", noteId: null });
    removeDraft(newNoteDraftKey("a1b2", "i1"));
    expect(readDraft(newNoteDraftKey("a1b2", "i1"))).toBeNull();
  });

  it("give back only what the editor could have written: a cleaned document and a known template", () => {
    localStorage.setItem("trips:note-draft:a1b2:new:i1", JSON.stringify({ doc: { type: "doc", content: [{ type: "image", attrs: { src: "x" } }, { type: "paragraph", content: [{ type: "text", text: "kept" }] }] }, template: "nope" }));
    expect(readDraft("trips:note-draft:a1b2:new:i1")).toEqual({ doc: doc("kept"), template: null, noteId: null });
    for (const junk of ["{", "null", "42", JSON.stringify({ doc: "text" }), JSON.stringify({ template: "swot" })]) {
      localStorage.setItem("trips:note-draft:a1b2:new:i2", junk);
      expect(readDraft("trips:note-draft:a1b2:new:i2")).toBeNull();
      expect(hasDraft("trips:note-draft:a1b2:new:i2")).toBe(false);
    }
  });

  it("a draft keeps its planned note id", () => {
    const planned = "0b6c1f0e-8d1a-4c7e-9f3a-2d5b8e9c1a47";
    writeDraft(newNoteDraftKey("a1b2", "i1"), { doc: doc("Half a page"), template: null, noteId: planned });
    expect(readDraft(newNoteDraftKey("a1b2", "i1"))).toEqual({ doc: doc("Half a page"), template: null, noteId: planned });
    // Only an id the phone could have made comes back.
    localStorage.setItem("trips:note-draft:a1b2:new:i2", JSON.stringify({ doc: doc("x"), template: null, noteId: "../other-note" }));
    expect(readDraft("trips:note-draft:a1b2:new:i2")).toEqual({ doc: doc("x"), template: null, noteId: null });
  });

  it("an old draft without noteId reads as noteId null", () => {
    localStorage.setItem("trips:note-draft:a1b2:new:i1", JSON.stringify({ doc: doc("Before the planned id"), template: "swot" }));
    expect(readDraft("trips:note-draft:a1b2:new:i1")).toEqual({ doc: doc("Before the planned id"), template: "swot", noteId: null });
  });

  it("are silently none when storage throws (private mode, full, or blocked)", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("QuotaExceededError");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("SecurityError");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("SecurityError");
    });
    expect(() => writeDraft(newNoteDraftKey("a1b2", "i1"), { doc: doc("x"), template: null, noteId: null })).not.toThrow();
    expect(readDraft(newNoteDraftKey("a1b2", "i1"))).toBeNull();
    expect(hasDraft(newNoteDraftKey("a1b2", "i1"))).toBe(false);
    expect(() => removeDraft(newNoteDraftKey("a1b2", "i1"))).not.toThrow();
  });

  it("are silently none when the page can't reach storage at all", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("SecurityError");
    });
    expect(() => writeDraft(newNoteDraftKey("a1b2", "i1"), { doc: doc("x"), template: null, noteId: null })).not.toThrow();
    expect(readDraft(newNoteDraftKey("a1b2", "i1"))).toBeNull();
    expect(hasDraft(newNoteDraftKey("a1b2", "i1"))).toBe(false);
  });

  it("tell subscribers when one appears or is removed, here or in another tab, but not on every keystroke", () => {
    const seen = vi.fn();
    const stop = subscribeDrafts(seen);
    writeDraft(newNoteDraftKey("a1b2", "i1"), { doc: doc("x"), template: null, noteId: null });
    writeDraft(newNoteDraftKey("a1b2", "i1"), { doc: doc("xy"), template: null, noteId: null });
    removeDraft(newNoteDraftKey("a1b2", "i1"));
    removeDraft(newNoteDraftKey("a1b2", "i1"));
    window.dispatchEvent(new StorageEvent("storage", { key: "trips:note-draft:a1b2:new:i1" }));
    expect(seen).toHaveBeenCalledTimes(3);
    stop();
    writeDraft(newNoteDraftKey("a1b2", "i1"), { doc: doc("x"), template: null, noteId: null });
    expect(seen).toHaveBeenCalledTimes(3);
  });
});
