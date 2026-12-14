"use client";

import dynamic from "next/dynamic";
import { createContext, useContext, type ComponentProps } from "react";
import { docText } from "@/lib/notes/doc";
import type NoteEditor from "./NoteEditor";
import { FILL, NO_ZOOM, TONES } from "./tone";

type EditorProps = ComponentProps<typeof NoteEditor>;

// The editor (TipTap and ProseMirror, ~140 KB gzipped) loads on its own, after the page, and only where a note
// shows or is written: link-only visitors never fetch it, and it holds up nothing else on the page. Until it
// comes, and if it never does, the note shows as plain text.

// next/dynamic gives its loading view no props: the waiting editor's reach it through this.
const Waiting = createContext<EditorProps | null>(null);

const BAR = "flex min-h-10 items-center border-b px-3 text-xs [@media(hover:none)]:min-h-13";

/** A note as plain text. In the composer, a box where the toolbar's bar says why it can't be typed in yet. */
function PlainNote({ value, editable, placeholder = "", surface = "calendar", fill = false, failed }: EditorProps & { failed: boolean }) {
  const tone = TONES[surface];
  const text = docText(value);
  if (!editable) return <p className={`whitespace-pre-wrap break-words text-sm leading-relaxed ${tone.ink2}`}>{text}</p>;
  return (
    <div className={`rounded-lg border ${tone.field} ${fill ? FILL : ""}`}>
      {failed ? (
        <p role="alert" className={`${BAR} ${tone.line} ${tone.error}`}>
          The editor didn&apos;t load. No signal? Reload the page to write.
        </p>
      ) : (
        <p role="status" className={`${BAR} ${tone.line} ${tone.dim}`}>
          Loading the editor…
        </p>
      )}
      <p className={`${fill ? "flex-1" : "min-h-[50dvh]"} whitespace-pre-wrap break-words px-3 py-2 text-sm leading-relaxed ${text ? tone.ink : tone.faint} ${NO_ZOOM}`}>
        {text || placeholder}
      </p>
    </div>
  );
}

function Loading() {
  const props = useContext(Waiting);
  return props ? <PlainNote {...props} failed={false} /> : null;
}

// No signal for the chunk: a failed import would reach the page's error boundary, so it settles on the plain note.
const Editor = dynamic<EditorProps>(
  () => import("./NoteEditor").catch(() => ({ default: (props: EditorProps) => <PlainNote {...props} failed /> })),
  { ssr: false, loading: Loading },
);

export default function LazyNoteEditor(props: EditorProps) {
  return (
    <Waiting.Provider value={props}>
      <Editor {...props} />
    </Waiting.Provider>
  );
}
