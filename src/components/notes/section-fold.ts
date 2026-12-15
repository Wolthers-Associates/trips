import { Extension, type Editor } from "@tiptap/react";
import { Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Fragment } from "@tiptap/pm/model";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { sectionsOf, type Section } from "@/lib/notes/sections";
import type { NoteDoc } from "@/lib/notes/types";
import { TAP } from "./tone";

/** localStorage key for one note's folded sections on this device. */
export const foldKey = (noteId: string) => `trips:note-fold:${noteId}`;

/** A section's identity for folding: its trimmed lower-case title and which occurrence of that title it is. */
export function foldId(sections: Section[], index: number): string {
  const title = sections[index].title.trim().toLowerCase();
  let occurrence = 0;
  for (let i = 0; i < index; i++) if (sections[i].title.trim().toLowerCase() === title) occurrence++;
  return `${title}#${occurrence}`;
}

/** What this device remembers as folded for the note. Blocked storage, or a value that isn't a list of strings, gives nothing folded. */
export function readFolded(noteId: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(foldKey(noteId)) ?? "[]");
    return Array.isArray(parsed) && parsed.every((x) => typeof x === "string") ? new Set(parsed as string[]) : new Set();
  } catch {
    return new Set();
  }
}

/** Remembers the folded sections; none folded removes the key. Full or blocked storage is ignored: folding is a convenience. */
export function writeFolded(noteId: string, folded: Set<string>): void {
  try {
    if (folded.size === 0) localStorage.removeItem(foldKey(noteId));
    else localStorage.setItem(foldKey(noteId), JSON.stringify([...folded]));
  } catch {
    // Nothing to do: the section is folded for now, and forgotten when the page is.
  }
}

// What is known about the sections of the document the plugin last saw: where the blocks after each heading are.
interface Placed {
  id: string;
  /** The heading's block index in doc.content, and where its node starts. */
  block: number;
  heading: number;
  /** Where the heading's text ends (the cursor's place at the end of the title). */
  headingEnd: number;
  /** The blocks after the heading are [from, to) in document positions; from === to when there are none. */
  from: number;
  to: number;
  /** Block indexes in doc.content, for the blocks after the heading. */
  blocks: number[];
}

interface FoldState {
  noteId: string | null;
  folded: Set<string>;
  placed: Placed[];
  /** Where the headings of the sections started here (startSection) are, for as long as they are in the document. */
  started: number[];
  /** The started sections with nothing in them: shown as an empty line to write in, and no part of the note yet. */
  blank: Placed[];
  decorations: DecorationSet;
}

type Msg =
  | { toggle: string; fold: boolean }
  | { start: number }
  | { unfold: string[] }
  | { unfoldBlock: number }
  | { noteId: string | null };

const KEY = new PluginKey<FoldState>("sectionFold");

/** The folded sections (as they stood before `trs`) whose hidden blocks a step of the transactions reaches into. */
function reached(trs: readonly Transaction[], old: EditorState, now: FoldState): string[] {
  const was = KEY.getState(old);
  if (!was) return [];
  let ranges = was.placed.filter((p) => was.folded.has(p.id) && p.to > p.from).map((p) => ({ id: p.id, from: p.from, to: p.to }));
  const hit = new Set<string>();
  for (const tr of trs) {
    if (!tr.docChanged) continue;
    tr.steps.forEach((step, i) => {
      const map = step.getMap();
      const size = tr.docs[i].content.size;
      map.forEach((oldStart, oldEnd) => {
        // Replacing everything (a template, a moved section, an outside update) is not an edit inside a section.
        if (oldStart <= 0 && oldEnd >= size) return;
        for (const r of ranges) if (oldStart < r.to && oldEnd > r.from) hit.add(r.id);
      });
      ranges = ranges.map((r) => ({ id: r.id, from: map.map(r.from, 1), to: map.map(r.to, -1) }));
    });
  }
  // A section that is gone (deleted whole, or renamed) has nothing to open.
  return [...hit].filter((id) => now.placed.some((p) => p.id === id));
}

function place(doc: EditorState["doc"]): Placed[] {
  const sections = sectionsOf(doc.toJSON() as NoteDoc);
  const offsets: number[] = [];
  let at = 0;
  doc.forEach((node) => {
    offsets.push(at);
    at += node.nodeSize;
  });
  return sections.map((s, i) => {
    const heading = offsets[s.from];
    const headingNode = doc.child(s.from);
    const headingEnd = heading + headingNode.nodeSize - 1;
    const blocks: number[] = [];
    for (let b = s.from + 1; b < s.to; b++) blocks.push(b);
    const to = s.to < doc.childCount ? offsets[s.to] : doc.content.size;
    return { id: foldId(sections, i), block: s.from, heading, headingEnd, from: headingEnd + 1, to, blocks };
  });
}

type Doc = EditorState["doc"];

/** The sections among `started` that hold nothing: no title, and only empty lines under it. */
function blankOf(doc: Doc, placed: Placed[], started: number[]): Placed[] {
  if (!started.length) return [];
  const empty = (b: number) => doc.child(b).content.size === 0;
  return placed.filter((p) => started.includes(p.heading) && empty(p.block) && p.blocks.every((b) => doc.child(b).type.name === "paragraph" && empty(b)));
}

/**
 * What goes with a blank section, as block indexes [from, to): all of it. At the end of the note an empty line stays
 * when what comes before isn't a line of text, as the editor keeps one after the last block.
 */
function blankBlocks(doc: Doc, p: Placed): [number, number] {
  const to = p.block + 1 + p.blocks.length;
  const keepsLast = to === doc.childCount && p.blocks.length > 0 && p.block > 0 && doc.child(p.block - 1).type.name !== "paragraph";
  return [p.block, keepsLast ? to - 1 : to];
}

/** Takes the blank sections out, as no step on the Undo list. */
function withoutBlank(state: EditorState, blank: Placed[]): Transaction {
  const tr = state.tr;
  for (const p of [...blank].reverse()) {
    const [first, last] = blankBlocks(state.doc, p);
    let size = 0;
    for (let b = first; b < last; b++) size += state.doc.child(b).nodeSize;
    tr.delete(p.heading, p.heading + size);
  }
  return tr.setMeta("addToHistory", false);
}

const isInside = (selection: Selection, p: Placed) => selection.from > p.heading && selection.to < p.to;

/**
 * A new section right after section `p`, which stays as it is: an empty level-2 heading with the cursor in it, so the
 * next thing typed is its title. Until then it is no part of the note (writtenDoc) and it goes when the cursor leaves.
 */
function startSection(state: EditorState, p: Placed): Transaction {
  const tr = state.tr.insert(p.to, state.schema.nodes.heading.create({ level: 2 }));
  return tr
    .setSelection(TextSelection.create(tr.doc, p.to + 1))
    .setMeta(KEY, { start: p.to } satisfies Msg)
    .setMeta("addToHistory", false)
    .scrollIntoView();
}

/** The cursor, back in a blank section's empty title. */
const backInto = (state: EditorState, p: Placed) => state.tr.setSelection(TextSelection.create(state.doc, p.heading + 1)).setMeta("addToHistory", false);

const CHEVRON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

function toggleSection(view: EditorView, id: string, fold: boolean) {
  const st = KEY.getState(view.state);
  // A section with nothing in it yet has nothing to fold.
  if (!st || st.blank.some((p) => p.id === id)) return;
  const tr = view.state.tr.setMeta(KEY, { toggle: id, fold } satisfies Msg).setMeta("addToHistory", false);
  const target = st.placed.find((p) => p.id === id);
  const { from, to } = view.state.selection;
  // A cursor left among the hidden blocks would type into text nobody sees: it goes to the end of the heading.
  if (fold && target && ((from > target.headingEnd && from < target.to) || (to > target.headingEnd && to < target.to))) {
    tr.setSelection(TextSelection.create(tr.doc, target.headingEnd));
  }
  view.dispatch(tr);
}

function foldButton(view: EditorView, id: string, folded: boolean): HTMLElement {
  const b = document.createElement("button");
  b.type = "button";
  b.setAttribute("aria-expanded", String(!folded));
  b.setAttribute("aria-label", folded ? "Unfold section" : "Fold section");
  b.contentEditable = "false";
  b.dataset.foldId = id;
  b.innerHTML = CHEVRON;
  // Tall enough to tap on a touch screen, without making the heading's line taller: the extra height is taken back by the margin.
  // The arrow sits at the text's left edge (the button's empty margin hangs out to the left) and the title follows close behind;
  // on touch the button is wider and reaches a few pixels over the first letters.
  b.className = `-ml-[5px] mr-0 inline-grid h-6 min-w-6 place-items-center align-middle opacity-60 hover:opacity-100 ${TAP} [@media(hover:none)]:-ml-[15px] [@media(hover:none)]:-mr-[9px] [@media(hover:none)]:min-w-11 [@media(hover:none)]:-my-2.5 ${folded ? "-rotate-90" : ""}`;
  // Keep focus (and the phone keyboard) in the text while pressing: iOS sends the pointer event first, desktops the mouse one.
  b.addEventListener("pointerdown", (e) => e.preventDefault());
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", () => {
    const hadFocus = document.activeElement === b;
    toggleSection(view, id, !folded);
    // The button is drawn anew; a keyboard user stays on it.
    if (hadFocus) view.dom.querySelector<HTMLElement>(`button[data-fold-id="${CSS.escape(id)}"]`)?.focus();
  });
  return b;
}

/** What a section's empty title says while a note is written (the editor's style draws it). */
const NEW_SECTION = "New section";

function build(doc: Doc, placed: Placed[], folded: Set<string>): DecorationSet {
  const list: Decoration[] = [];
  for (const p of placed) {
    const isFolded = folded.has(p.id);
    if (doc.child(p.block).content.size === 0) list.push(Decoration.node(p.heading, p.headingEnd + 1, { "data-new-section": NEW_SECTION }));
    list.push(
      Decoration.widget(p.heading + 1, (view) => foldButton(view, p.id, isFolded), {
        side: -1,
        key: `fold:${p.id}:${isFolded}`,
        ignoreSelection: true,
        stopEvent: () => true,
      }),
    );
    if (!isFolded) continue;
    // Hidden from sight and from assistive technology, but still in the document: it is saved, and found by search.
    let pos = p.from;
    for (const b of p.blocks) {
      const node = doc.child(b);
      list.push(Decoration.node(pos, pos + node.nodeSize, { class: "hidden", hidden: "" }));
      pos += node.nodeSize;
    }
  }
  return DecorationSet.create(doc, list);
}

function initial(doc: EditorState["doc"], noteId: string | null): FoldState {
  const placed = place(doc);
  const folded = noteId ? readFolded(noteId) : new Set<string>();
  return { noteId, folded, placed, started: [], blank: [], decorations: noteId ? build(doc, placed, folded) : DecorationSet.empty };
}

/** How long after a tap below a folded section the system may still move the cursor for it. */
const TAP_SETTLES_MS = 400;

/** Takes the blank sections out; a cursor in one goes to the end of what is shown before it. */
function dropBlank(view: EditorView): void {
  const st = KEY.getState(view.state);
  if (!st?.blank.length) return;
  const tr = withoutBlank(view.state, st.blank);
  const from = st.blank.find((p) => isInside(view.state.selection, p));
  if (from) {
    const before = st.placed.filter((p) => p.heading < from.heading).at(-1);
    const at = before && st.folded.has(before.id) ? TextSelection.create(tr.doc, before.headingEnd) : Selection.near(tr.doc.resolve(tr.mapping.map(from.heading, -1)), -1);
    tr.setSelection(at);
  }
  view.dispatch(tr);
}

/** TipTap extension: a fold button on each level-2 heading, and the blocks of a folded section hidden. Inert without a noteId. */
export function SectionFold(opts: { noteId: string | null; /** The id as it is now, asked when the editor starts: the id the extension was made with can be out of date by then. */ currentId?: () => string | null }) {
  return Extension.create({
    name: "sectionFold",
    addProseMirrorPlugins() {
      // When a tap last started a section. An iPad may move the cursor for that same tap too, a moment after the page has
      // handled it, to the nearest text it finds: for TAP_SETTLES_MS such a move is undone.
      let tapped = 0;
      return [
        new Plugin<FoldState>({
          key: KEY,
          state: {
            init: (_, state) => initial(state.doc, opts.currentId ? opts.currentId() : opts.noteId),
            apply(tr, prev, _old, next) {
              const msg = tr.getMeta(KEY) as Msg | undefined;
              let { noteId, folded } = prev;
              let placed = prev.placed;
              let { started, blank } = prev;
              const docChanged = tr.docChanged;
              if (docChanged) {
                placed = place(next.doc);
                if (started.length) {
                  const kept = started.map((pos) => tr.mapping.mapResult(pos, 1)).filter((r) => !r.deletedAfter);
                  started = kept.map((r) => r.pos).filter((pos) => placed.some((p) => p.heading === pos));
                }
                if (msg && "start" in msg) started = [...started, msg.start];
                blank = blankOf(next.doc, placed, started);
              }
              if (msg && "noteId" in msg && msg.noteId !== noteId) {
                // The same note re-keyed by the server keeps what is folded here and moves it. An editor with nothing folded has
                // nothing to move: it shows what is stored under the new id.
                folded = noteId && msg.noteId && folded.size > 0 ? folded : msg.noteId ? readFolded(msg.noteId) : new Set();
                noteId = msg.noteId;
              } else if (msg && "toggle" in msg) {
                folded = new Set(folded);
                if (msg.fold) folded.add(msg.toggle);
                else folded.delete(msg.toggle);
                // The user folded or unfolded something: forget what no section is called any more.
                const ids = new Set(placed.map((p) => p.id));
                folded = new Set([...folded].filter((id) => ids.has(id)));
              } else if (msg && "unfold" in msg) {
                folded = new Set(folded);
                for (const id of msg.unfold) folded.delete(id);
              } else if (msg && "unfoldBlock" in msg) {
                const id = placed.find((p) => p.block === msg.unfoldBlock || p.blocks.includes(msg.unfoldBlock))?.id;
                if (id && folded.has(id)) {
                  folded = new Set(folded);
                  folded.delete(id);
                }
              }
              if (docChanged && folded.size) {
                // A section whose title changed is a different section: what was folded under the old title is open again.
                const was = new Set(prev.placed.map((p) => p.id));
                const now = new Set(placed.map((p) => p.id));
                const gone = [...folded].filter((id) => was.has(id) && !now.has(id));
                if (gone.length) folded = new Set([...folded].filter((id) => !gone.includes(id)));
              }
              if (!noteId) return { noteId, folded, placed, started, blank, decorations: DecorationSet.empty };
              if (!docChanged && folded === prev.folded && noteId === prev.noteId) return prev;
              return { noteId, folded, placed, started, blank, decorations: build(next.doc, placed, folded) };
            },
          },
          props: {
            decorations: (state) => KEY.getState(state)?.decorations ?? null,
            handleDOMEvents: {
              // A click below a folded last section writes below it. Left to the browser, the cursor would go to the end of
              // the folded title, where typing changes the title and opens the section.
              mousedown(view, event) {
                tapped = 0;
                const st = KEY.getState(view.state);
                const last = st?.placed.at(-1);
                if (!st?.noteId || !last || !view.editable || event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return false;
                const blank = st.blank.find((p) => p.id === last.id);
                if (!blank && !st.folded.has(last.id)) return false;
                const line = view.nodeDOM(last.heading);
                if (!(line instanceof HTMLElement) || event.clientY <= line.getBoundingClientRect().bottom) return false;
                event.preventDefault();
                tapped = Date.now();
                view.dispatch(blank ? backInto(view.state, blank) : startSection(view.state, last));
                view.focus();
                return true;
              },
            },
            handleKeyDown(view, event) {
              tapped = 0;
              const st = KEY.getState(view.state);
              const { selection } = view.state;
              if (!st?.noteId || !view.editable || !selection.empty || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return false;
              const blank = st.blank.find((p) => p.headingEnd === selection.from);
              if (blank) {
                // The empty line waits for its title; Backspace takes it away again.
                if (event.key === "Backspace") dropBlank(view);
                return event.key === "Enter" || event.key === "Backspace";
              }
              // Enter at the end of a folded title writes below the section, not among the text it hides.
              const folded = event.key === "Enter" && st.placed.find((p) => p.headingEnd === selection.from && st.folded.has(p.id));
              if (!folded) return false;
              view.dispatch(startSection(view.state, folded));
              return true;
            },
          },
          // A cursor among hidden blocks never stays. One that was put there (an arrow key, a new block, a jump) opens
          // their section, and so does a block added to a folded section (Enter at the end of its heading makes one). One that only ended up there (a whole-document replace keeps its place at the end) goes to the
          // end of the section's heading, so a section that was moved stays folded.
          appendTransaction(trs, old, next) {
            const st = KEY.getState(next);
            if (!st) return null;
            // A section started here and left with nothing in it goes.
            const left = st.blank.filter((p) => !isInside(next.selection, p));
            if (left.length) {
              if (Date.now() - tapped < TAP_SETTLES_MS && !trs.some((t) => t.docChanged)) return backInto(next, left[left.length - 1]);
              return withoutBlank(next, left);
            }
            if (st.folded.size === 0) return null;
            // An edit that reaches into a folded section (a join from the heading below, a delete across it) opens it, so
            // nothing is changed out of sight. A fold toggle, a rename and a whole-document replace are not such edits.
            const touched = reached(trs, old, st);
            if (touched.length) return next.tr.setMeta(KEY, { unfold: touched } satisfies Msg).setMeta("addToHistory", false);
            if (!next.selection.empty) return null;
            const at = next.selection.from;
            const hit = st.placed.find((p) => st.folded.has(p.id) && at > p.from && at < p.to);
            if (!hit) return null;
            const before = KEY.getState(old)?.placed.find((p) => p.id === hit.id);
            const grew = !!before && before.blocks.length < hit.blocks.length;
            // A tap can't be meant for text that isn't shown: it was below the section, and writes there.
            if (!grew && trs.some((t) => t.getMeta("pointer")) && !trs.some((t) => t.docChanged)) return startSection(next, hit);
            if (grew || trs.some((t) => t.selectionSet)) return next.tr.setMeta(KEY, { unfold: [hit.id] } satisfies Msg).setMeta("addToHistory", false);
            return next.tr.setSelection(TextSelection.create(next.doc, hit.headingEnd)).setMeta("addToHistory", false);
          },
          view() {
            return {
              update(view, prevState) {
                const now = KEY.getState(view.state);
                const was = KEY.getState(prevState);
                if (!now || !was) return;
                if (now.noteId !== was.noteId) {
                  // Re-keyed while the note is open: what is folded moves to the new key.
                  if (was.noteId && now.noteId && now.folded === was.folded) {
                    writeFolded(now.noteId, now.folded);
                    writeFolded(was.noteId, new Set());
                  }
                } else if (now.noteId && now.folded !== was.folded) {
                  writeFolded(now.noteId, now.folded);
                }
              },
            };
          },
        }),
      ];
    },
  });
}

/** Tells the editor which note it holds, without making it again: the id of a new note can change while it is written. */
export function setFoldNoteId(editor: Editor, noteId: string | null): void {
  if (editor.isDestroyed || KEY.getState(editor.state)?.noteId === noteId || !KEY.getState(editor.state)) return;
  editor.view.dispatch(editor.state.tr.setMeta(KEY, { noteId } satisfies Msg).setMeta("addToHistory", false));
}

/** Opens the section that holds block `index` of doc.content, if it is folded (a jump into it). */
export function unfoldBlock(editor: Editor, index: number): void {
  if (editor.isDestroyed || !KEY.getState(editor.state)?.folded.size) return;
  editor.view.dispatch(editor.state.tr.setMeta(KEY, { unfoldBlock: index } satisfies Msg).setMeta("addToHistory", false));
}

/** The note as written: the document without a section that was started and has nothing in it yet. */
export function writtenDoc(editor: Editor): Doc {
  const { doc } = editor.state;
  const blank = KEY.getState(editor.state)?.blank ?? [];
  if (!blank.length) return doc;
  const out = blank.map((p) => blankBlocks(doc, p));
  const blocks = Array.from({ length: doc.childCount }, (_, b) => b).filter((b) => !out.some(([from, to]) => b >= from && b < to));
  return doc.copy(Fragment.from(blocks.map((b) => doc.child(b))));
}

/** Whether the cursor is in a section that was started and has nothing in it yet. */
export const inNewSection = (editor: Editor): boolean => KEY.getState(editor.state)?.blank.some((p) => isInside(editor.state.selection, p)) ?? false;

/** Before the page itself changes the note or jumps in it: an empty new section goes, so blocks count as they do in writtenDoc. */
export function dropNewSections(editor: Editor): void {
  if (!editor.isDestroyed) dropBlank(editor.view);
}
