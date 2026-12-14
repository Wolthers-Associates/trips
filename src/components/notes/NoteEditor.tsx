"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Highlight from "@tiptap/extension-highlight";
import Placeholder from "@tiptap/extension-placeholder";
import type { NoteDoc } from "@/lib/notes/types";
import { NO_ZOOM, TAP, TONES, type NotesSurface } from "./tone";

// The one editor for notes: writing them, and showing them read-only (so nothing is rendered from raw HTML).
// The schema is the whole paste filter: StarterKit's extras are switched off, so pasted quotes, code, links,
// strike, rules and images become plain text or drop out; underline and highlight (one colour) are kept. The server's cleanDoc checks again.
function noteExtensions(placeholder: string) {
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
  ];
}

// Headings, lists and tick boxes inside the editor; Tailwind's reset strips them otherwise.
const BODY = [
  "break-words text-sm leading-relaxed outline-none",
  "[&>:first-child]:mt-0 [&_p]:my-1",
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
].join(" ");

type Mark = "bold" | "italic" | "underline" | "highlight" | "heading" | "bullet" | "numbered" | "tick";

const BUTTONS: { key: Mark; label: string; icon: React.ReactNode; run: (e: Editor) => void }[] = [
  { key: "bold", label: "Bold", icon: <span className="font-bold">B</span>, run: (e) => e.chain().focus().toggleBold().run() },
  { key: "italic", label: "Italic", icon: <span className="font-serif italic">I</span>, run: (e) => e.chain().focus().toggleItalic().run() },
  { key: "underline", label: "Underline", icon: <span className="underline">U</span>, run: (e) => e.chain().focus().toggleUnderline().run() },
  {
    key: "highlight",
    label: "Highlight",
    icon: <span className="rounded-sm bg-current/15 px-1">H</span>,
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

const NOTHING_ACTIVE: Record<Mark, boolean> = { bold: false, italic: false, underline: false, highlight: false, heading: false, bullet: false, numbered: false, tick: false };

export default function NoteEditor({
  value,
  onChange,
  editable,
  placeholder = "",
  surface = "calendar",
  label = "Note",
}: {
  value: NoteDoc;
  onChange?: (doc: NoteDoc) => void;
  editable: boolean;
  placeholder?: string;
  surface?: NotesSurface;
  /** The editable box's accessible name. */
  label?: string;
}) {
  const tone = TONES[surface];
  // What the editor last showed or reported; a value that differs came from outside (a template) and is loaded.
  const shown = useRef<NoteDoc>(value);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  const [extensions] = useState(() => noteExtensions(placeholder));
  const [initial] = useState(value);
  const editorProps = useMemo(
    (): { attributes: Record<string, string> } => ({
      attributes: editable
        ? // Writing happens on the note screen: half of it to write in, and a tap anywhere there lands in the text.
          { "aria-label": label, "aria-multiline": "true", class: `${BODY} ${tone.ink} ${tone.highlight} ${tone.placeholder} ${NO_ZOOM} min-h-[50dvh] px-3 py-2` }
        : // Read-only: a note, not a text field.
          { role: "none", class: `${BODY} ${tone.ink2} ${tone.highlight}` },
    }),
    [editable, label, tone],
  );

  const editor = useEditor(
    {
      // Only ever rendered in the browser (LazyNoteEditor loads it with ssr: false), so the editor is made at once:
      // no empty frame between the plain text shown meanwhile and the note.
      immediatelyRender: true,
      editable,
      extensions,
      content: initial,
      editorProps,
      onUpdate: ({ editor: e }) => {
        const doc = e.getJSON() as NoteDoc;
        shown.current = doc;
        onChangeRef.current?.(doc);
      },
    },
    [],
  );

  useEffect(() => {
    if (!editor || value === shown.current) return;
    shown.current = value;
    editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);

  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false);
  }, [editor, editable]);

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
    <div className={`rounded-lg border ${tone.field} ${tone.focus}`}>
      <div role="toolbar" aria-label="Formatting" className={`sticky z-10 flex flex-wrap gap-0.5 rounded-t-lg border-b px-1 py-1 ${tone.line} ${tone.stick}`}>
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
            className={`grid h-8 min-w-8 place-items-center rounded-md px-1.5 text-sm ${tone.ink2} ${tone.pressed} ${TAP} [@media(hover:none)]:min-w-11`}
          >
            {b.icon}
          </button>
        ))}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
