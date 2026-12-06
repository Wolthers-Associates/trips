import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editDraftKey, hasDraft, newNoteDraftKey, readDraft, removeDraft, subscribeDrafts, writeDraft } from "./drafts";
import type { NoteDoc } from "./types";

const doc = (text: string): NoteDoc => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("note drafts", () => {
  it("are kept per visit for a new note and per note for an edit", () => {
    expect(newNoteDraftKey("i1")).toBe("trips:note-draft:new:i1");
    expect(editDraftKey("n1")).toBe("trips:note-draft:edit:n1");
  });

  it("keep a document and its template, and give them back", () => {
    writeDraft(newNoteDraftKey("i1"), { doc: doc("Half a page"), template: "swot" });
    expect(hasDraft(newNoteDraftKey("i1"))).toBe(true);
    expect(hasDraft(newNoteDraftKey("i2"))).toBe(false);
    expect(readDraft(newNoteDraftKey("i1"))).toEqual({ doc: doc("Half a page"), template: "swot" });
    removeDraft(newNoteDraftKey("i1"));
    expect(readDraft(newNoteDraftKey("i1"))).toBeNull();
  });

  it("give back only what the editor could have written: a cleaned document and a known template", () => {
    localStorage.setItem("trips:note-draft:new:i1", JSON.stringify({ doc: { type: "doc", content: [{ type: "image", attrs: { src: "x" } }, { type: "paragraph", content: [{ type: "text", text: "kept" }] }] }, template: "nope" }));
    expect(readDraft("trips:note-draft:new:i1")).toEqual({ doc: doc("kept"), template: null });
    for (const junk of ["{", "null", "42", JSON.stringify({ doc: "text" }), JSON.stringify({ template: "swot" })]) {
      localStorage.setItem("trips:note-draft:new:i2", junk);
      expect(readDraft("trips:note-draft:new:i2")).toBeNull();
      expect(hasDraft("trips:note-draft:new:i2")).toBe(false);
    }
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
    expect(() => writeDraft(newNoteDraftKey("i1"), { doc: doc("x"), template: null })).not.toThrow();
    expect(readDraft(newNoteDraftKey("i1"))).toBeNull();
    expect(hasDraft(newNoteDraftKey("i1"))).toBe(false);
    expect(() => removeDraft(newNoteDraftKey("i1"))).not.toThrow();
  });

  it("are silently none when the page can't reach storage at all", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("SecurityError");
    });
    expect(() => writeDraft(newNoteDraftKey("i1"), { doc: doc("x"), template: null })).not.toThrow();
    expect(readDraft(newNoteDraftKey("i1"))).toBeNull();
    expect(hasDraft(newNoteDraftKey("i1"))).toBe(false);
  });

  it("tell subscribers when one appears or is removed, here or in another tab, but not on every keystroke", () => {
    const seen = vi.fn();
    const stop = subscribeDrafts(seen);
    writeDraft(newNoteDraftKey("i1"), { doc: doc("x"), template: null });
    writeDraft(newNoteDraftKey("i1"), { doc: doc("xy"), template: null });
    removeDraft(newNoteDraftKey("i1"));
    removeDraft(newNoteDraftKey("i1"));
    window.dispatchEvent(new StorageEvent("storage", { key: "trips:note-draft:new:i1" }));
    expect(seen).toHaveBeenCalledTimes(3);
    stop();
    writeDraft(newNoteDraftKey("i1"), { doc: doc("x"), template: null });
    expect(seen).toHaveBeenCalledTimes(3);
  });
});
