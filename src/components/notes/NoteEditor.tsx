"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { closeHistory } from "@tiptap/pm/history";
import { Selection } from "@tiptap/pm/state";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Highlight from "@tiptap/extension-highlight";
import Placeholder from "@tiptap/extension-placeholder";
import type { NoteDoc } from "@/lib/notes/types";
import { dropNewSections, inNewSection, SectionFold, setFoldNoteId, unfoldBlock, writtenDoc } from "./section-fold";
import { FILL, NO_ZOOM, TAP, TONES, type NotesSurface } from "./tone";

// The one editor for notes: writing them, and showing them read-only (so nothing is rendered from raw HTML).
// The schema is the whole paste filter: StarterKit's extras are switched off, so pasted quotes, code, links,
// strike, rules and images become plain text or drop out; underline and highlight (one colour) are kept. The server's cleanDoc checks again.
function noteExtensions(placeholder: string, currentId: () => string | null) {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      blockquote: false,
      code: false,
      codeBlock: false,
      horizontalRule: false,
      link: false,
      strike: false,
    }),
    // One colour, so the mark carries no attributes (multicolor off adds none).
    Highlight.configure({ multicolor: false }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder }),
    // Folding only changes what is drawn; the document is never touched. Without a note id it does nothing.
    SectionFold({ noteId: currentId(), currentId }),
  ];
}

// Headings, lists and tick boxes inside the editor; Tailwind's reset strips them otherwise.
const BODY = [
  "break-words text-sm leading-relaxed outline-none",
  "[&>:first-child]:mt-0 [&_p]:my-1",
  // A block jumped to lands under the sticky toolbar, not behind it.
  "[&>*]:scroll-mt-14",
  "[&_u]:underline [&_u]:underline-offset-2 [&_mark]:rounded-sm [&_mark]:px-0.5",
  "[&_h2]:mb-1 [&_h2]:mt-3 [&_h2]:text-[15px] [&_h2]:font-semibold",
  "[&_h3]:mb-1 [&_h3]:mt-2 [&_h3]:text-sm [&_h3]:font-semibold",
  "[&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_li>p]:my-0",
  "[&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:pl-0",
  "[&_li[data-checked]]:flex [&_li[data-checked]]:items-start [&_li[data-checked]]:gap-2",
  "[&_li[data-checked]>label]:flex-none [&_li[data-checked]>label]:pt-[3px]",
  "[&_li[data-checked]>div]:min-w-0 [&_li[data-checked]>div]:flex-1",
  "[&_input[type=checkbox]]:h-4 [&_input[type=checkbox]]:w-4",
  "[&_p.is-editor-empty:first-child]:before:pointer-events-none [&_p.is-editor-empty:first-child]:before:float-left",
  "[&_p.is-editor-empty:first-child]:before:h-0 [&_p.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]",
  // A section's title while it is empty, in a note being written: "New section" after the fold arrow, where the typing goes.
  "[&[contenteditable=true]_h2[data-new-section]]:relative [&[contenteditable=true]_h2[data-new-section]]:before:pointer-events-none [&[contenteditable=true]_h2[data-new-section]]:before:absolute",
  "[&[contenteditable=true]_h2[data-new-section]]:before:left-5 [&[contenteditable=true]_h2[data-new-section]]:before:opacity-40 [&[contenteditable=true]_h2[data-new-section]]:before:content-[attr(data-new-section)]",
].join(" ");

type Mark = "bold" | "italic" | "underline" | "highlight" | "heading" | "bullet" | "numbered" | "tick";

const BUTTONS: { key: Mark; label: string; icon: React.ReactNode; run: (e: Editor) => void }[] = [
  { key: "bold", label: "Bold", icon: <span className="font-bold">B</span>, run: (e) => e.chain().focus().toggleBold().run() },
  { key: "italic", label: "Italic", icon: <span className="font-serif italic">I</span>, run: (e) => e.chain().focus().toggleItalic().run() },
  { key: "underline", label: "Underline", icon: <span className="underline">U</span>, run: (e) => e.chain().focus().toggleUnderline().run() },
  {
    key: "highlight",
    label: "Highlight",
    // The page's highlighter colour behind an "A" (drawn where the tone is known, below).
    icon: <span className="px-1">A</span>,
    run: (e) => e.chain().focus().toggleHighlight().run(),
  },
  {
    key: "heading",
    label: "Heading",
    icon: <span className="font-semibold">H</span>,
    run: (e) => (e.isActive("heading") ? e.chain().focus().setParagraph().run() : e.chain().focus().toggleHeading({ level: 2 }).run()),
  },
  {
    key: "bullet",
    label: "Bullet list",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M9 6h11M9 12h11M9 18h11" />
        <circle cx="4.5" cy="6" r="1" fill="currentColor" />
        <circle cx="4.5" cy="12" r="1" fill="currentColor" />
        <circle cx="4.5" cy="18" r="1" fill="currentColor" />
      </svg>
    ),
    run: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    key: "numbered",
    label: "Numbered list",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M10 6h10M10 12h10M10 18h10M4 4.5l1.5-1v5M3.5 8.5h3M3.5 14.5a1.5 1.5 0 0 1 3 .5L3.5 20.5h3" />
      </svg>
    ),
    run: (e) => e.chain().focus().toggleOrderedList().run(),
  },
  {
    key: "tick",
    label: "Tick boxes",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="6" height="6" rx="1" />
        <path d="M4.5 7l1 1 2-2M13 7h8M3 15h6v6H3zM13 18h8" />
      </svg>
    ),
    run: (e) => e.chain().focus().toggleTaskList().run(),
  },
];

/** What the note page asks of the editor it holds: moving sections and types are whole-document changes, and the section list jumps. */
export interface NoteEditorHandle {
  /**
   * Replaces the whole document in one step that Undo reverses (typing before or after it is its own step), keeping
   * focus. A function is given the document as the editor holds it at that moment, so what it returns is built from
   * the newest text, never from a copy the caller kept earlier.
   */
  replaceDoc(next: NoteDoc | ((current: NoteDoc) => NoteDoc)): void;
  /** Scrolls block `index` of doc.content to the top of the page and puts the cursor at its start. */
  goToBlock(index: number): void;
  /** The index in doc.content of the block holding the cursor, or null. */
  cursorBlock(): number | null;
}

// A new section with nothing in it yet is no block of the note.
const cursorBlockOf = (e: Editor): number | null => (e.isDestroyed || inNewSection(e) ? null : e.state.selection.$from.index(0));

/** The note as the editor holds it: it keeps an empty line after a last list or title. Given it from the start, adding the line is no change. */
function withLastLine(doc: NoteDoc): NoteDoc {
  const last = doc.content?.at(-1);
  return !last || last.type === "paragraph" ? doc : { ...doc, content: [...doc.content!, { type: "paragraph" }] };
}

const NOTHING_ACTIVE: Record<Mark, boolean> = { bold: false, italic: false, underline: false, highlight: false, heading: false, bullet: false, numbered: false, tick: false };

export default function NoteEditor({
  value,
  onChange,
  editable,
  placeholder = "",
  surface = "calendar",
  label = "Note",
  handleRef,
  onCursor,
  noteId = null,
  fill = false,
}: {
  value: NoteDoc;
  onChange?: (doc: NoteDoc) => void;
  editable: boolean;
  placeholder?: string;
  surface?: NotesSurface;
  /** The editable box's accessible name. */
  label?: string;
  /** Filled with the editor's handle (see NoteEditorHandle) while it is mounted. */
  handleRef?: Ref<NoteEditorHandle>;
  /** The block under the cursor, whenever the cursor or the text changes (the section list marks its section). */
  onCursor?: (block: number | null) => void;
  /** The note's id: sections can be folded, and what is folded is remembered on this device under it. It may change while the editor lives (a new note's id is settled by the server); the editor is not made again. */
  noteId?: string | null;
  /** On the note screen: the box grows to the bottom of the page column (at least half the screen), and a tap anywhere in it lands in the text. */
  fill?: boolean;
}) {
  const tone = TONES[surface];
  // What the editor last showed or reported; a value that differs came from outside (a template) and is loaded.
  const shown = useRef<NoteDoc>(value);
  const onChangeRef = useRef(onChange);
  const onCursorRef = useRef(onCursor);
  useEffect(() => {
    onChangeRef.current = onChange;
    onCursorRef.current = onCursor;
  });
  // The id the editor is started with is the current one, not the one the page first had.
  const noteIdRef = useRef(noteId);
  noteIdRef.current = noteId;
  const [extensions] = useState(() => noteExtensions(placeholder, () => noteIdRef.current));
  const [initial] = useState(() => (editable ? withLastLine(value) : value));
  // The note as it was last shown from outside or reported: an update that leaves it the same is no change.
  const told = useRef<ReturnType<typeof writtenDoc> | null>(null);
  const editorProps = useMemo(
    (): { attributes: Record<string, string> } => ({
      attributes: editable
        ? // Writing happens on the note screen: half of it to write in, and a tap anywhere there lands in the text.
          { "aria-label": label, "aria-multiline": "true", class: `${BODY} ${tone.ink} ${tone.highlight} ${tone.placeholder} ${NO_ZOOM} ${fill ? "flex-1" : "min-h-[50dvh]"} px-3 py-2` }
        : // Read-only: a note, not a text field.
          { role: "none", class: `${BODY} ${tone.ink2} ${tone.highlight}` },
    }),
    [editable, label, tone, fill],
  );

  const editor = useEditor(
    {
      // Only ever rendered in the browser (LazyNoteEditor never renders it on the server), so the editor is made at once:
      // no empty frame between the plain text shown meanwhile and the note.
      immediatelyRender: true,
      editable,
      extensions,
      content: initial,
      editorProps,
      onUpdate: ({ editor: e }) => {
        const written = writtenDoc(e);
        if (!told.current?.eq(written)) {
          told.current = written;
          const doc = written.toJSON() as NoteDoc;
          shown.current = doc;
          onChangeRef.current?.(doc);
        }
        onCursorRef.current?.(cursorBlockOf(e));
      },
      onSelectionUpdate: ({ editor: e }) => onCursorRef.current?.(cursorBlockOf(e)),
    },
    [],
  );

  if (editor && !told.current) told.current = writtenDoc(editor);

  useEffect(() => {
    if (!editor || value === shown.current) return;
    shown.current = value;
    editor.commands.setContent(value, { emitUpdate: false });
    told.current = writtenDoc(editor);
  }, [editor, value]);

  useEffect(() => {
    if (editor) setFoldNoteId(editor, noteId);
  }, [editor, noteId]);

  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false);
  }, [editor, editable]);

  useImperativeHandle(
    handleRef,
    () => ({
      replaceDoc(change) {
        // Through the editor's own update, so the caller hears of it as of any typing and keeps it the same way. A
        // read-only editor (the screen is closing) changes nothing; the same document is no step on the Undo list.
        if (!editor || editor.isDestroyed || !editor.isEditable) return;
        dropNewSections(editor);
        const current = editor.getJSON() as NoteDoc;
        const next = typeof change === "function" ? change(current) : change;
        if (JSON.stringify(current) === JSON.stringify(next)) return;
        // History groups steps made within half a second: close the group on both sides, or typing just before or
        // after would be undone together with the replacement.
        editor.view.dispatch(closeHistory(editor.state.tr));
        // Focus is its own command: on a phone it moves focus at once, which makes a transaction, and one built in the
        // same chain would then be applied to a newer state (a "mismatched transaction").
        editor.commands.setContent(next, { emitUpdate: true });
        editor.view.dispatch(closeHistory(editor.state.tr));
        editor.commands.focus();
      },
      goToBlock(index) {
        if (!editor || editor.isDestroyed) return;
        dropNewSections(editor);
        const { doc } = editor.state;
        if (index < 0 || index >= doc.childCount) return;
        // A jump into a folded section opens it first, so there is something to land on.
        unfoldBlock(editor, index);
        let pos = 0;
        for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
        // The cursor goes to the first place text can be in the block; a read-only note has none, and only scrolls.
        if (editor.isEditable) {
          editor.commands.setTextSelection(Selection.near(doc.resolve(pos + 1), 1).from);
          editor.commands.focus();
        }
        const dom = editor.view.nodeDOM(pos);
        if (dom instanceof Element) dom.scrollIntoView({ block: "start" });
      },
      cursorBlock: () => (editor ? cursorBlockOf(editor) : null),
    }),
    [editor],
  );

  const active =
    useEditorState({
      editor,
      selector: ({ editor: e }): Record<Mark, boolean> =>
        e
          ? {
              bold: e.isActive("bold"),
              italic: e.isActive("italic"),
              underline: e.isActive("underline"),
              highlight: e.isActive("highlight"),
              heading: e.isActive("heading"),
              bullet: e.isActive("bulletList"),
              numbered: e.isActive("orderedList"),
              tick: e.isActive("taskList"),
            }
          : NOTHING_ACTIVE,
    }) ?? NOTHING_ACTIVE;

  if (!editable) return <EditorContent editor={editor} />;

  return (
    <div className={`rounded-lg border ${tone.field} ${tone.focus} ${fill ? FILL : ""}`}>
      <div role="toolbar" aria-label="Formatting" className={`sticky z-10 flex flex-nowrap gap-0.5 overflow-x-auto rounded-t-lg border-b px-1 py-1 [scrollbar-width:none] ${tone.line} ${tone.stick}`}>
        {BUTTONS.map((b) => (
          <button
            key={b.key}
            type="button"
            aria-label={b.label}
            aria-pressed={active[b.key]}
            disabled={!editor}
            // Keep focus (and the phone keyboard) in the text while tapping a button: iOS sends the pointer
            // event first, desktops the mouse one. The click still comes.
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor && b.run(editor)}
            className={`grid h-8 min-w-8 flex-none place-items-center rounded-md px-1.5 text-sm ${tone.ink2} ${tone.pressed} ${TAP} [@media(hover:none)]:min-w-11`}
          >
            {b.key === "highlight" ? <span className={`rounded-sm px-1 ${tone.swatch}`}>A</span> : b.icon}
          </button>
        ))}
      </div>
      <EditorContent editor={editor} className={fill ? "flex flex-1 flex-col" : undefined} />
    </div>
  );
}
