"use client";

import { useEffect, useState, useSyncExternalStore, type ComponentProps, type ComponentType } from "react";
import { docText } from "@/lib/notes/doc";
import type NoteEditor from "./NoteEditor";
import { FILL, NO_ZOOM, TONES } from "./tone";

type EditorProps = ComponentProps<typeof NoteEditor>;

// The editor (TipTap and ProseMirror, ~140 KB gzipped) loads on its own, after the page, and only where notes can be
// written (a Notes section that can write starts it: preloadNoteEditor) or a note shows: link-only visitors never
// fetch it, and it holds up nothing else on the page. Until it comes, and if it never does, the note shows as plain
// text. The page may be opened with signal and the first note written without: so the section fetches it early, and
// a load that failed is tried again the next time an editor opens, never kept as failed for the page.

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

// The editor once its code has come, for the whole page; null until then. A load under way is shared.
let loaded: ComponentType<EditorProps> | null = null;
let loading: Promise<void> | null = null;
const waiting = new Set<() => void>();

/**
 * Fetches the editor's code, the one way it is ever fetched. Resolves once it is here; rejects when it can't come (no
 * signal), and the next call tries again.
 */
export function preloadNoteEditor(): Promise<void> {
  if (loaded) return Promise.resolve();
  loading ??= import("./NoteEditor").then(
    (m) => {
      loaded = m.default;
      waiting.forEach((tell) => tell());
    },
    (e: unknown) => {
      loading = null;
      throw e;
    },
  );
  return loading;
}

function subscribe(tell: () => void): () => void {
  waiting.add(tell);
  return () => waiting.delete(tell);
}

export default function LazyNoteEditor(props: EditorProps) {
  // Never on the server, nor while the page hydrates (the server's HTML has the plain note): the editor is the
  // browser's alone. Once its code is here, an editor that opens is the editor at once.
  const Editor = useSyncExternalStore(subscribe, () => loaded, () => null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (Editor) return;
    let live = true;
    // A failed load is shown, not thrown: it would reach the page's error boundary.
    preloadNoteEditor().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [Editor]);
  return Editor ? <Editor {...props} /> : <PlainNote {...props} failed={failed} />;
}
