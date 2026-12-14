import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { docText } from "@/lib/notes/doc";
import { sectionsOf } from "@/lib/notes/sections";
import type { NoteDoc } from "@/lib/notes/types";
import { SectionFold, foldId, foldKey, readFolded, setFoldNoteId, writeFolded } from "./section-fold";

const h2 = (text: string): NoteDoc => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const p = (text: string): NoteDoc => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc = (...content: NoteDoc[]): NoteDoc => ({ type: "doc", content });

// Lead, then Quality (two blocks), Logistics (one block).
const NOTE = doc(p("Lead"), h2("Quality"), p("Screen 17"), p("Moisture ok"), h2("Logistics"), p("Truck at 9"));

const made: Editor[] = [];
function make(noteId: string | null, content: NoteDoc = NOTE) {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({ element, extensions: [StarterKit.configure({ heading: { levels: [2, 3] } }), SectionFold({ noteId })], content });
  made.push(editor);
  return editor;
}
const buttons = (e: Editor) => [...e.view.dom.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")];
const blockEls = (e: Editor) => [...e.view.dom.children] as HTMLElement[];
const hidden = (el: Element) => el.classList.contains("hidden");

afterEach(() => {
  while (made.length) made.pop()!.destroy();
  document.body.innerHTML = "";
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("foldId", () => {
  it("tells two sections with the same title apart", () => {
    const sections = sectionsOf(doc(h2("Quality"), p("a"), h2(" quality "), p("b"), h2("Other")));
    expect(foldId(sections, 0)).toBe("quality#0");
    expect(foldId(sections, 1)).toBe("quality#1");
    expect(foldId(sections, 2)).toBe("other#0");
  });
});

describe("readFolded and writeFolded", () => {
  it("round-trip, and a blocked localStorage gives an empty set without throwing", () => {
    writeFolded("n1", new Set(["quality#0", "other#0"]));
    expect(localStorage.getItem(foldKey("n1"))).not.toBeNull();
    expect(readFolded("n1")).toEqual(new Set(["quality#0", "other#0"]));
    // An empty set removes the key.
    writeFolded("n1", new Set());
    expect(localStorage.getItem(foldKey("n1"))).toBeNull();

    // Not JSON, or not an array of strings: nothing is folded.
    localStorage.setItem(foldKey("n2"), "{nope");
    expect(readFolded("n2").size).toBe(0);
    localStorage.setItem(foldKey("n2"), JSON.stringify([1, "a"]));
    expect(readFolded("n2").size).toBe(0);
    localStorage.setItem(foldKey("n2"), JSON.stringify({ a: 1 }));
    expect(readFolded("n2").size).toBe(0);

    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(blocked);
    expect(readFolded("n1").size).toBe(0);
    expect(() => writeFolded("n1", new Set(["a#0"]))).not.toThrow();
    expect(() => writeFolded("n1", new Set())).not.toThrow();
  });
});

describe("SectionFold", () => {
  it("the fold button hides the section's blocks and sets aria-expanded=false", () => {
    const e = make("n1");
    const quality = buttons(e)[0];
    expect(quality).toHaveAttribute("aria-expanded", "true");
    expect(quality).toHaveAttribute("aria-label", "Fold section");
    quality.click();
    // The button is drawn again, so look it up again.
    expect(buttons(e)[0]).toHaveAttribute("aria-expanded", "false");
    expect(buttons(e)[0]).toHaveAttribute("aria-label", "Unfold section");
    const els = blockEls(e);
    expect(els.map(hidden)).toEqual([false, false, true, true, false, false]);
    expect(els[2]).toHaveAttribute("hidden");
    expect(buttons(e)[1]).toHaveAttribute("aria-expanded", "true");
    expect(readFolded("n1")).toEqual(new Set(["quality#0"]));
    buttons(e)[0].click();
    expect(blockEls(e).some(hidden)).toBe(false);
    expect(readFolded("n1").size).toBe(0);
  });

  it("the heading stays", () => {
    const e = make("n1");
    buttons(e)[0].click();
    const heading = blockEls(e)[1];
    expect(heading.tagName).toBe("H2");
    expect(hidden(heading)).toBe(false);
    expect(heading.textContent).toContain("Quality");
  });

  it("the button sits before the heading text, outside the document", () => {
    const e = make("n1");
    const heading = blockEls(e)[1];
    expect(heading.firstElementChild).toBe(buttons(e)[0]);
    expect(buttons(e)[0].className).toContain("[@media(hover:none)]:min-h-11");
    // Not content: it isn't in what is saved, shown as text, or copied.
    expect(JSON.stringify(e.getJSON())).not.toContain("Fold");
    expect(docText(e.getJSON() as NoteDoc)).not.toContain("Fold");
  });

  it("a mouse press or tap on the button does not take focus from the text", () => {
    const e = make("n1");
    const b = buttons(e)[0];
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    b.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    const ptr = new Event("pointerdown", { bubbles: true, cancelable: true });
    b.dispatchEvent(ptr);
    expect(ptr.defaultPrevented).toBe(true);
  });

  it("folding changes neither getJSON() nor docText, and says nothing to onUpdate", () => {
    const e = make("n1");
    const onUpdate = vi.fn();
    e.on("update", onUpdate);
    const json = JSON.stringify(e.getJSON());
    const text = docText(e.getJSON() as NoteDoc);
    buttons(e)[0].click();
    expect(JSON.stringify(e.getJSON())).toBe(json);
    expect(docText(e.getJSON() as NoteDoc)).toBe(text);
    buttons(e)[0].click();
    expect(JSON.stringify(e.getJSON())).toBe(json);
    expect(onUpdate).not.toHaveBeenCalled();
    // And no undo step.
    expect(e.can().undo()).toBe(false);
  });

  it("a folded section is still folded after the editor is made again with the same noteId", () => {
    const first = make("n1");
    buttons(first)[0].click();
    first.destroy();
    const again = make("n1");
    expect(blockEls(again).map(hidden)).toEqual([false, false, true, true, false, false]);
    expect(buttons(again)[0]).toHaveAttribute("aria-expanded", "false");
  });

  it("with no noteId there are no fold buttons", () => {
    const e = make(null);
    expect(buttons(e)).toHaveLength(0);
    expect(blockEls(e).some(hidden)).toBe(false);
  });

  it("folding with the cursor inside the section moves it to the end of the heading", () => {
    const e = make("n1");
    e.commands.setTextSelection(18); // inside "Screen 17"
    buttons(e)[0].click();
    const { $from } = e.state.selection;
    expect($from.parent.type.name).toBe("heading");
    expect($from.parentOffset).toBe($from.parent.content.size);
  });

  it("a cursor that lands in a folded section unfolds it", () => {
    const e = make("n1");
    buttons(e)[0].click();
    e.commands.setTextSelection(18);
    expect(blockEls(e).some(hidden)).toBe(false);
    expect(readFolded("n1").size).toBe(0);
  });

  it("a new block typed under a folded heading unfolds the section", () => {
    const e = make("n1");
    buttons(e)[0].click();
    // Cursor at the end of the "Quality" heading, then Enter.
    e.commands.setTextSelection(14);
    const headingEnd = e.state.selection.$from.pos;
    expect(e.state.selection.$from.parent.type.name).toBe("heading");
    e.commands.splitBlock();
    expect(e.state.selection.$from.pos).toBeGreaterThan(headingEnd);
    expect(blockEls(e).some(hidden)).toBe(false);
  });

  it("renaming a heading unfolds it", () => {
    const e = make("n1");
    buttons(e)[0].click();
    expect(blockEls(e)[2]).toHaveClass("hidden");
    e.chain().focus().insertContentAt(10, "s").run();
    expect(blockEls(e).some(hidden)).toBe(false);
    expect(readFolded("n1").size).toBe(0);
  });

  it("a section stays folded when it is moved, and a stored identity with no section is ignored", () => {
    localStorage.setItem(foldKey("n1"), JSON.stringify(["quality#0", "ghost#0"]));
    const e = make("n1");
    expect(blockEls(e).map(hidden)).toEqual([false, false, true, true, false, false]);
    e.commands.setContent(doc(p("Lead"), h2("Logistics"), p("Truck at 9"), h2("Quality"), p("Screen 17"), p("Moisture ok")), { emitUpdate: true });
    expect(blockEls(e).map(hidden)).toEqual([false, false, false, false, true, true]);
    // Not pruned just by typing.
    expect(readFolded("n1")).toEqual(new Set(["quality#0", "ghost#0"]));
    // Pruned when the user folds something.
    buttons(e)[0].click();
    expect(readFolded("n1")).toEqual(new Set(["quality#0", "logistics#0"]));
  });

  const TWO = doc(p("Lead"), h2("Quality"), p("Screen 17"), h2("Logistics"), p("Truck at 9"));
  const TWO_BARE = doc(p("Lead"), h2("Quality"), p("Screen 17"), h2("Logistics"));
  const isHidden = (e: Editor) => blockEls(e).some(hidden);

  it("Backspace at the start of the heading after a folded section unfolds it, shows the joined text, and one undo restores both sections", () => {
    for (const content of [TWO, TWO_BARE]) {
      const e = make("n1", content);
      const original = JSON.stringify(e.getJSON());
      buttons(e)[0].click();
      expect(isHidden(e)).toBe(true);
      e.commands.setTextSelection(27); // start of "Logistics"
      expect(e.commands.joinBackward()).toBe(true);
      expect(isHidden(e)).toBe(false);
      expect(e.view.dom.textContent).toContain("Screen 17Logistics");
      const parent = e.state.selection.$from.parent;
      expect(parent.textContent).toContain("Logistics");
      expect(e.view.nodeDOM(e.state.selection.$from.before())).not.toHaveClass("hidden");
      expect(e.commands.undo()).toBe(true);
      // (A trailing empty paragraph is added by the editor after a last heading; it is not part of what the join changed.)
      expect(sectionsOf(e.getJSON() as NoteDoc).map((x) => x.title)).toEqual(["Quality", "Logistics"]);
      if (content === TWO) expect(JSON.stringify(e.getJSON())).toBe(original);
      expect(e.can().undo()).toBe(false);
      e.destroy();
      localStorage.clear();
    }
  });

  it("a selection across a folded section that is deleted unfolds it, and one undo brings the text back, visible", () => {
    const e = make("n1", TWO);
    const original = JSON.stringify(e.getJSON());
    buttons(e)[0].click();
    e.commands.setTextSelection({ from: 17, to: 30 });
    e.commands.deleteSelection();
    expect(isHidden(e)).toBe(false);
    expect(e.commands.undo()).toBe(true);
    expect(JSON.stringify(e.getJSON())).toBe(original);
    expect(isHidden(e)).toBe(false);
  });

  it("a delete that removes a folded section's hidden text from the visible heading's end unfolds it, and undo shows the text", () => {
    const e = make("n1", TWO);
    const original = JSON.stringify(e.getJSON());
    buttons(e)[0].click();
    // From the end of "Quality" to the end of the hidden paragraph: the cursor stays in visible text, the section keeps its title.
    e.commands.setTextSelection({ from: 14, to: 25 });
    e.commands.deleteSelection();
    expect(buttons(e)[0]).toHaveAttribute("aria-expanded", "true");
    expect(e.commands.undo()).toBe(true);
    expect(JSON.stringify(e.getJSON())).toBe(original);
    expect(isHidden(e)).toBe(false);
  });

  it("Select-all with no edit leaves the fold alone", () => {
    const e = make("n1", TWO);
    buttons(e)[0].click();
    e.commands.selectAll();
    expect(blockEls(e).map(hidden)).toEqual([false, false, true, false, false]);
  });

  it("an editor made with another id, given the id the folds are stored under, shows them and leaves them stored", () => {
    writeFolded("B", new Set(["quality#0"]));
    const e = make("A", TWO);
    expect(isHidden(e)).toBe(false);
    setFoldNoteId(e, "B");
    expect(blockEls(e).map(hidden)).toEqual([false, false, true, false, false]);
    expect(readFolded("B")).toEqual(new Set(["quality#0"]));
    expect(readFolded("A").size).toBe(0);
  });
});
