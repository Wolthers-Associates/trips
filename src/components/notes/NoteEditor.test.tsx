import { afterEach, describe, expect, it, vi } from "vitest";
import { createRef, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import NoteEditor, { type NoteEditorHandle } from "./NoteEditor";
import { EMPTY_DOC } from "@/lib/notes/doc";
import { templateById } from "@/lib/notes/templates";
import { readFolded } from "./section-fold";
import type { NoteDoc } from "@/lib/notes/types";

const LABELS = ["Bold", "Italic", "Underline", "Highlight", "Heading", "Bullet list", "Numbered list", "Tick boxes"];

const doc = (...content: NoteDoc[]): NoteDoc => ({ type: "doc", content });
const p = (text: string): NoteDoc => ({ type: "paragraph", content: [{ type: "text", text }] });

function paste(target: Element, data: { html?: string; text?: string }) {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
  event.clipboardData = {
    getData: (type: string) => (type === "text/html" ? (data.html ?? "") : type === "text/plain" ? (data.text ?? "") : ""),
    types: [...(data.html ? ["text/html"] : []), "text/plain"],
    files: [],
  };
  act(() => {
    target.dispatchEvent(event);
  });
}

const box = () => screen.getByRole("textbox", { name: "Note" });
const lastDoc = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[0] as NoteDoc;

describe("NoteEditor", () => {
  it("shows a note read-only: its headings and lists, no toolbar, nothing editable", () => {
    render(
      <NoteEditor
        editable={false}
        value={doc(
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Quality" }] },
          { type: "bulletList", content: [{ type: "listItem", content: [p("Screen 17/18")] }] },
        )}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Quality" })).toBeInTheDocument();
    expect(screen.getByText("Screen 17/18").closest("ul")).not.toBeNull();
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(document.querySelector("[contenteditable='true']")).toBeNull();
  });

  it("gives the editable editor a toolbar with named, unpressed buttons", () => {
    render(<NoteEditor editable value={EMPTY_DOC} onChange={vi.fn()} />);
    const toolbar = screen.getByRole("toolbar", { name: "Formatting" });
    for (const name of LABELS) {
      const button = screen.getByRole("button", { name });
      expect(toolbar).toContainElement(button);
      expect(button).toHaveAttribute("aria-pressed", "false");
      expect(button.className).toContain("[@media(hover:none)]:min-h-11");
    }
    expect(box()).toHaveAttribute("contenteditable", "true");
    // 16px on touch screens, or iOS zooms the page when the note is tapped.
    expect(box().className).toContain("[@media(hover:none)]:text-base");
  });

  it("is half the screen tall by default, and with fill grows to the bottom of the page column (never under half)", () => {
    const { unmount } = render(<NoteEditor editable value={EMPTY_DOC} onChange={vi.fn()} />);
    expect(box().className).toContain("min-h-[50dvh]");
    expect(box().className).not.toMatch(/(^|\s)flex-1(\s|$)/);
    unmount();
    render(<NoteEditor editable value={EMPTY_DOC} onChange={vi.fn()} fill />);
    const root = screen.getByRole("toolbar", { name: "Formatting" }).parentElement as HTMLElement;
    expect(root.className).toContain("flex min-h-[50dvh] flex-1 flex-col");
    // The text area takes all of the box under the toolbar, so a tap anywhere in it lands in the note.
    expect(box().className).toMatch(/(^|\s)flex-1(\s|$)/);
    expect(box().className).not.toContain("min-h-[50dvh]");
    expect(box().parentElement?.className).toContain("flex flex-1 flex-col");
  });

  it("presses Bold and Italic, and keeps the editor focused while doing it", () => {
    render(<NoteEditor editable value={EMPTY_DOC} onChange={vi.fn()} />);
    const bold = screen.getByRole("button", { name: "Bold" });
    // Tapping a toolbar button must not take focus (and the iPhone keyboard) away from the text.
    expect(fireEvent.mouseDown(bold)).toBe(false);
    // On iOS the tap arrives as a pointer event first; letting it through blurs the text and drops the keyboard.
    expect(fireEvent.pointerDown(bold)).toBe(false);
    fireEvent.click(bold);
    expect(bold).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Italic" }));
    expect(screen.getByRole("button", { name: "Italic" })).toHaveAttribute("aria-pressed", "true");
  });

  it("the toolbar has Underline and Highlight, and they toggle aria-pressed", () => {
    const onChange = vi.fn();
    render(<NoteEditor editable value={EMPTY_DOC} onChange={onChange} />);
    const toolbar = screen.getByRole("toolbar", { name: "Formatting" });
    const names = Array.from(toolbar.querySelectorAll("button")).map((b) => b.getAttribute("aria-label"));
    expect(names.slice(0, 4)).toEqual(["Bold", "Italic", "Underline", "Highlight"]);
    for (const name of ["Underline", "Highlight"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-pressed", "false");
    }
    // Typing under both marks stores them without any colour attribute.
    fireEvent.click(screen.getByRole("button", { name: "Underline" }));
    fireEvent.click(screen.getByRole("button", { name: "Highlight" }));
    act(() => {
      (box() as HTMLElement & { editor: { commands: { insertContent: (t: string) => void } } }).editor.commands.insertContent("hi");
    });
    expect(lastDoc(onChange).content![0].content![0]).toEqual({
      type: "text",
      text: "hi",
      marks: [{ type: "underline" }, { type: "highlight" }],
    });
  });

  it("shows underline and highlight on a note read-only, with no toolbar", () => {
    const marked = doc({
      type: "paragraph",
      content: [
        { type: "text", text: "under", marks: [{ type: "underline" }] },
        { type: "text", text: "light", marks: [{ type: "highlight" }] },
      ],
    });
    render(<NoteEditor editable={false} value={marked} />);
    expect(screen.getByText("under").tagName).toBe("U");
    expect(screen.getByText("light").tagName).toBe("MARK");
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("turns the line into a level-2 heading, a bullet list, a numbered list and a tick-box list", () => {
    const onChange = vi.fn();
    render(<NoteEditor editable value={doc(p("Next steps"))} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Heading" }));
    expect(lastDoc(onChange).content?.[0]).toMatchObject({ type: "heading", attrs: { level: 2 } });
    expect(screen.getByRole("button", { name: "Heading" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Heading" }));
    expect(lastDoc(onChange).content?.[0]).toMatchObject({ type: "paragraph" });

    fireEvent.click(screen.getByRole("button", { name: "Bullet list" }));
    expect(lastDoc(onChange).content?.[0].type).toBe("bulletList");
    expect(screen.getByRole("button", { name: "Bullet list" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Numbered list" }));
    expect(lastDoc(onChange).content?.[0].type).toBe("orderedList");
    expect(screen.getByRole("button", { name: "Numbered list" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Bullet list" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "Tick boxes" }));
    expect(lastDoc(onChange).content?.[0].type).toBe("taskList");
    expect(screen.getByRole("button", { name: "Tick boxes" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps bold, italic and lists when pasting, and drops quotes, code, strike, links, rules and images", () => {
    const onChange = vi.fn();
    render(<NoteEditor editable value={EMPTY_DOC} onChange={onChange} />);
    paste(box(), {
      html:
        '<blockquote><p>quoted</p></blockquote>' +
        '<p><s>s</s><code>c</code><a href="https://x.test">link</a><strong>b</strong><em>i</em></p>' +
        '<pre><code>block</code></pre><hr><img src="https://x.test/a.png">' +
        "<ul><li>bullet</li></ul><ol><li>number</li></ol>",
    });
    const json = JSON.stringify(lastDoc(onChange));
    for (const gone of ["blockquote", "codeBlock", "horizontalRule", "image", '"strike"', '"code"', '"link"', "https://x.test"]) {
      expect(json).not.toContain(gone);
    }
    expect(json).toContain('"marks":[{"type":"bold"}],"text":"b"');
    expect(json).toContain('"marks":[{"type":"italic"}],"text":"i"');
    expect(json).toContain('"type":"bulletList"');
    expect(json).toContain('"type":"orderedList"');
    expect(json).toContain('"text":"quoted"');
    // Struck, code and linked text stays, as plain text.
    expect(json).toContain('"text":"sclink"');
  });

  it("turns a pasted level-1 heading into a plain paragraph (headings are levels 2 and 3 only)", () => {
    const onChange = vi.fn();
    render(<NoteEditor editable value={EMPTY_DOC} onChange={onChange} />);
    paste(box(), { html: "<h1>Big</h1><h3>Small</h3><h4>Tiny</h4>" });
    const blocks = lastDoc(onChange).content ?? [];
    expect(blocks.find((b) => JSON.stringify(b).includes("Big"))?.type).toBe("paragraph");
    expect(blocks.find((b) => JSON.stringify(b).includes("Small"))).toMatchObject({ type: "heading", attrs: { level: 3 } });
    expect(blocks.find((b) => JSON.stringify(b).includes("Tiny"))?.type).toBe("paragraph");
  });

  it("shows a new value given from outside, such as a template, without echoing it back", () => {
    const onChange = vi.fn();
    const { rerender } = render(<NoteEditor editable value={EMPTY_DOC} onChange={onChange} />);
    rerender(<NoteEditor editable value={templateById("swot")!.doc} onChange={onChange} />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Strengths", "Weaknesses", "Opportunities", "Threats"]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the text being typed when the parent hands back the same doc", () => {
    const onChange = vi.fn();
    function Parent() {
      // Stands in for a composer that stores each change and passes it back down.
      const [value, setValue] = useState<NoteDoc>(EMPTY_DOC);
      return <NoteEditor editable value={value} onChange={(d) => (onChange(d), setValue(d))} />;
    }
    render(<Parent />);
    paste(box(), { text: "Arábica bags" });
    // Put the cursor after "Arábica" (TipTap hangs the editor on its element), then type twice there.
    const editor = (box() as HTMLElement & { editor: { commands: { setTextSelection: (pos: number) => void } } }).editor;
    act(() => editor.commands.setTextSelection(1 + "Arábica".length));
    paste(box(), { text: " 52" });
    // Reloading the same doc would throw the cursor to the end, and this would land after "bags".
    paste(box(), { text: " mil" });
    expect(lastDoc(onChange)).toEqual(doc(p("Arábica 52 mil bags")));
  });

  it("shows the placeholder on an empty editable note", () => {
    render(<NoteEditor editable value={EMPTY_DOC} onChange={vi.fn()} placeholder="Write your note…" />);
    expect(box().querySelector("[data-placeholder='Write your note…']")).not.toBeNull();
  });

  it("uses the trip page's colours on the trip surface", () => {
    render(<NoteEditor editable value={EMPTY_DOC} onChange={vi.fn()} surface="trip" />);
    expect(box().className).toContain("text-it-ink");
    expect(box().className).not.toContain("text-cal-");
  });
});

type Inner = HTMLElement & { editor: { commands: { undo(): boolean; setTextSelection(pos: number): boolean }; getJSON(): NoteDoc; state: { selection: { $from: { parentOffset: number } } } } };
const inner = () => box() as Inner;
const h2 = (t: string): NoteDoc => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: t }] });

describe("NoteEditor handle", () => {
  const before = doc(h2("Quality"), p("Screen 17"), h2("Next steps"), p("Send samples"));
  const after = doc(h2("Next steps"), p("Send samples"), h2("Quality"), p("Screen 17"));

  it("replaceDoc swaps the document and one undo restores the old one", () => {
    const handle = createRef<NoteEditorHandle>();
    const onChange = vi.fn();
    render(<NoteEditor editable value={before} onChange={onChange} handleRef={handle} />);
    act(() => handle.current!.replaceDoc(after));
    expect(screen.getAllByRole("heading", { level: 2 }).map((x) => x.textContent)).toEqual(["Next steps", "Quality"]);
    // The editor's normal change path reports it, once: that is how the session keeps it.
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(lastDoc(onChange)).toEqual(after);
    act(() => void inner().editor.commands.undo());
    expect(inner().editor.getJSON()).toEqual(before);
  });

  it("replaceDoc with the same document changes nothing and reports nothing", () => {
    const handle = createRef<NoteEditorHandle>();
    const onChange = vi.fn();
    render(<NoteEditor editable value={before} onChange={onChange} handleRef={handle} />);
    act(() => handle.current!.replaceDoc(structuredClone(before)));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("replaceDoc does nothing while the editor is not editable", () => {
    const handle = createRef<NoteEditorHandle>();
    const onChange = vi.fn();
    render(<NoteEditor editable={false} value={before} onChange={onChange} handleRef={handle} />);
    act(() => handle.current!.replaceDoc(after));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getAllByRole("heading", { level: 2 }).map((x) => x.textContent)).toEqual(["Quality", "Next steps"]);
  });

  it("goToBlock moves the cursor to that block", () => {
    const handle = createRef<NoteEditorHandle>();
    render(<NoteEditor editable value={before} onChange={vi.fn()} handleRef={handle} />);
    act(() => handle.current!.goToBlock(2));
    expect(handle.current!.cursorBlock()).toBe(2);
    expect(inner().editor.state.selection.$from.parentOffset).toBe(0);
  });

  it("goToBlock scrolls the block to the top of the page, on a read-only editor too", () => {
    const handle = createRef<NoteEditorHandle>();
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    render(<NoteEditor editable={false} value={before} handleRef={handle} />);
    act(() => handle.current!.goToBlock(2));
    expect(scroll).toHaveBeenCalledWith({ block: "start" });
    expect(scroll.mock.instances[0]).toBe(screen.getByRole("heading", { level: 2, name: "Next steps" }));
    scroll.mockRestore();
  });

  it("cursorBlock reports the block under the cursor, and onCursor says when it moves", () => {
    const handle = createRef<NoteEditorHandle>();
    const onCursor = vi.fn();
    render(<NoteEditor editable value={before} onChange={vi.fn()} handleRef={handle} onCursor={onCursor} />);
    // Block 1 is the paragraph "Screen 17": "Quality" (7 letters) takes positions 0-9.
    act(() => void inner().editor.commands.setTextSelection(11));
    expect(handle.current!.cursorBlock()).toBe(1);
    expect(onCursor).toHaveBeenLastCalledWith(1);
  });

  it("type, replace and type again are three undo steps, and the second undo restores exactly the document before the replace", () => {
    const handle = createRef<NoteEditorHandle>();
    render(<NoteEditor editable value={before} onChange={vi.fn()} handleRef={handle} />);
    const e = () => inner().editor as unknown as { commands: { undo(): boolean; insertContent(t: string): boolean }; getJSON(): NoteDoc };
    act(() => void e().commands.insertContent("X"));
    const beforeReplace = e().getJSON();
    // All within 500 ms: without a closed history group these would be one undo step.
    act(() => handle.current!.replaceDoc(after));
    act(() => void e().commands.insertContent("Y"));
    const typedAfter = e().getJSON();
    expect(typedAfter).not.toEqual(after);
    act(() => void e().commands.undo());
    expect(e().getJSON()).toEqual(after);
    act(() => void e().commands.undo());
    expect(e().getJSON()).toEqual(beforeReplace);
    act(() => void e().commands.undo());
    expect(e().getJSON()).toEqual(before);
  });

  it("replaceDoc given a function works from the editor's document at that moment", () => {
    const handle = createRef<NoteEditorHandle>();
    const onChange = vi.fn();
    render(<NoteEditor editable value={before} onChange={onChange} handleRef={handle} />);
    // Typing the page has not heard of (no update event): the function still sees it.
    const view = (inner().editor as unknown as { view: { dispatch(tr: unknown): void }; state: { tr: { insertText(t: string, p: number): { setMeta(k: string, v: boolean): unknown } } } });
    act(() => view.view.dispatch(view.state.tr.insertText("typed ", 1).setMeta("preventUpdate", true)));
    let seen: NoteDoc | null = null;
    act(() => handle.current!.replaceDoc((current) => ((seen = current), after)));
    expect(JSON.stringify(seen)).toContain("typed Quality");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("the Highlight button is an A on the highlighter colour, and the toolbar is one row that scrolls sideways", () => {
    render(<NoteEditor editable value={EMPTY_DOC} onChange={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Highlight" });
    expect(button).toHaveTextContent("A");
    expect(button.querySelector("span")!.className).toContain("bg-it-today-ring");
    const toolbar = screen.getByRole("toolbar", { name: "Formatting" });
    expect(toolbar.className).toContain("overflow-x-auto");
    expect(toolbar.className).toContain("flex-nowrap");
    expect(toolbar.className).toContain("sticky");
    expect(toolbar.className).not.toContain("flex-wrap");
    expect(screen.getByRole("button", { name: "Heading" })).toHaveTextContent("H");
  });

  it("highlights with the one colour on both surfaces", () => {
    const { unmount } = render(<NoteEditor editable value={EMPTY_DOC} onChange={vi.fn()} surface="calendar" />);
    expect(box().className).toContain("[&_mark]:bg-it-today-ring");
    unmount();
    render(<NoteEditor editable value={EMPTY_DOC} onChange={vi.fn()} surface="trip" />);
    expect(box().className).toContain("[&_mark]:bg-it-today-ring");
  });
});

describe("NoteEditor folding", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const note = doc(h2("Quality"), p("Screen 17"), h2("Next steps"), p("Send samples"));
  const foldButtons = () => screen.queryAllByRole("button", { name: /fold section/i });
  const hiddenBlocks = () => [...document.querySelectorAll(".ProseMirror > *")].map((el) => el.classList.contains("hidden"));

  it("goToBlock into a folded section unfolds it, on a read-only editor too", () => {
    for (const editable of [true, false]) {
      const handle = createRef<NoteEditorHandle>();
      vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
      const { unmount } = render(<NoteEditor editable={editable} value={note} onChange={vi.fn()} handleRef={handle} noteId="fold-goto" />);
      fireEvent.click(foldButtons()[0]);
      expect(hiddenBlocks()).toEqual([false, true, false, false]);
      act(() => handle.current!.goToBlock(1));
      expect(hiddenBlocks()).toEqual([false, false, false, false]);
      unmount();
    }
  });

  it("folding in the writer is no change: onChange is not called, folding again is not either", () => {
    const onChange = vi.fn();
    render(<NoteEditor editable value={note} onChange={onChange} noteId="fold-quiet" />);
    fireEvent.click(foldButtons()[0]);
    fireEvent.click(foldButtons()[0]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("a new noteId keeps the same editor and the fold, and moves what is stored", () => {
    const { rerender } = render(<NoteEditor editable value={note} onChange={vi.fn()} noteId="planned-1" />);
    fireEvent.click(foldButtons()[0]);
    const node = box();
    rerender(<NoteEditor editable value={note} onChange={vi.fn()} noteId="server-1" />);
    expect(box()).toBe(node);
    expect(hiddenBlocks()).toEqual([false, true, false, false]);
    expect(readFolded("server-1")).toEqual(new Set(["quality#0"]));
    expect(readFolded("planned-1").size).toBe(0);
  });

  it("a read-only note folds too, and with no noteId has no buttons", () => {
    const { unmount } = render(<NoteEditor editable={false} value={note} noteId="fold-read" />);
    fireEvent.click(foldButtons()[1]);
    expect(hiddenBlocks()).toEqual([false, false, false, true]);
    unmount();
    localStorage.clear();
    render(<NoteEditor editable={false} value={note} />);
    expect(foldButtons()).toHaveLength(0);
  });
});

describe("NoteEditor, a note opened to write and only looked at", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const ticks: NoteDoc = { type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [p("Send samples")] }] };
  const foldLast = () => fireEvent.click(screen.getAllByRole("button", { name: "Fold section" }).at(-1)!);
  /** A press below everything the note shows (jsdom lays nothing out: every title is at 0). */
  function pressBelow() {
    vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    vi.spyOn(view() as { posAtCoords(): unknown }, "posAtCoords").mockReturnValue(null);
    fireEvent.mouseDown(box(), { button: 0, clientY: 500 });
  }
  const view = () => (inner().editor as unknown as { view: unknown }).view;
  const type = (text: string) => {
    const e = inner().editor as unknown as { view: { dispatch(tr: unknown): void }; state: { tr: { insertText(t: string): unknown } } };
    act(() => e.view.dispatch(e.state.tr.insertText(text)));
  };

  it("placing the cursor or folding says nothing, though the note ends in a list or a title", () => {
    for (const note of [doc(h2("Next steps"), ticks), doc(p("Lead"), h2("Next steps"))]) {
      const onChange = vi.fn();
      const { unmount } = render(<NoteEditor editable value={note} onChange={onChange} noteId="look" />);
      act(() => void inner().editor.commands.setTextSelection(2));
      foldLast();
      expect(onChange).not.toHaveBeenCalled();
      unmount();
      localStorage.clear();
    }
  });

  it("a click below a folded last section says nothing until something is typed; then the new section is in the note", () => {
    const onChange = vi.fn();
    const onCursor = vi.fn();
    render(<NoteEditor editable value={doc(h2("Next steps"), ticks)} onChange={onChange} onCursor={onCursor} noteId="below" />);
    foldLast();
    pressBelow();
    expect(document.querySelector("[data-new-section]")).not.toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    // It is in no section of the note.
    expect(onCursor).toHaveBeenLastCalledWith(null);
    type("Buyers");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(lastDoc(onChange).content!.filter((b) => b.type === "heading").map((b) => b.content?.[0].text)).toEqual(["Next steps", "Buyers"]);
    expect(onCursor).not.toHaveBeenLastCalledWith(null);
  });

  it("an empty title is drawn with its words, as no text of the note", () => {
    render(<NoteEditor editable value={doc(h2("Next steps"), ticks)} onChange={vi.fn()} noteId="below" />);
    expect(box().className).toContain("[&[contenteditable=true]_h2[data-new-section]]:before:content-[attr(data-new-section)]");
  });

  it("goToBlock and replaceDoc count and work without the empty line", () => {
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    const handle = createRef<NoteEditorHandle>();
    const onChange = vi.fn();
    render(<NoteEditor editable value={doc(h2("Next steps"), p("Send samples"))} onChange={onChange} handleRef={handle} noteId="below" />);
    foldLast();
    pressBelow();
    expect(handle.current!.cursorBlock()).toBeNull();
    act(() => handle.current!.goToBlock(0));
    expect(document.querySelector("[data-new-section]")).toBeNull();
    pressBelow();
    let seen: NoteDoc | null = null;
    let at: number | null = -1;
    act(() =>
      handle.current!.replaceDoc((current) => {
        seen = current;
        at = handle.current!.cursorBlock();
        return { ...current, content: [...current.content!, h2("Crop"), p("x")] };
      }),
    );
    expect(seen).toEqual(doc(h2("Next steps"), p("Send samples")));
    expect(at).toBe(0);
    expect(lastDoc(onChange)).toEqual(doc(h2("Next steps"), p("Send samples"), h2("Crop"), p("x")));
  });
});
