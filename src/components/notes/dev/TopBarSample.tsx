"use client";

// Development only: the note writer's top bar as NoteWriter lays it out, in a state the dev page can't reach by
// itself (its saves have no session): a conflict, with Load that version and Keep mine, or the long "on the device"
// line. For looking at the bar at every width; the buttons do nothing here.
import { useEffect, useState } from "react";
import type { SaveStatus } from "@/lib/notes/use-note-session";
import NoteMore from "../NoteMore";
import NoteScreen from "../NoteScreen";
import NoteTypeMenu from "../NoteTypeMenu";
import SaveState, { needsAnswer } from "../SaveState";
import { TAP, TONES } from "../tone";
import { useWide } from "../useWide";

export default function TopBarSample({ status }: { status: SaveStatus }) {
  const surface = "calendar";
  const tone = TONES[surface];
  const wide = useWide();
  const asking = needsAnswer(status);
  // The note screen goes on document.body: only in the browser, as the writer only ever opens there.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const saveLine = <SaveState status={status} message="Sign in to write notes." surface={surface} onKeepMine={() => {}} onLoadTheirs={() => {}} />;
  const share = (
    <label className={`flex w-fit items-center gap-2 text-xs ${tone.ink2} ${TAP}`}>
      <input type="checkbox" defaultChecked className="h-4 w-4" />
      Share with host
    </label>
  );
  if (!mounted) return null;
  return (
    <NoteScreen
      label="Note on Cooxupé"
      title="Cooxupé"
      when="Tue 6 Jul · 14:00–16:30"
      surface={surface}
      wide
      onClose={() => {}}
      status={
        wide ? (
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex-none">
              <NoteTypeMenu value="minutes" surface={surface} onPick={() => {}} />
            </div>
            <div className="flex-none whitespace-nowrap">{share}</div>
            {!asking && <div className="min-w-0">{saveLine}</div>}
          </div>
        ) : asking ? null : (
          saveLine
        )
      }
      notice={asking ? saveLine : undefined}
      actions={
        <>
          <button type="button" className={`rounded-md px-4 py-1.5 text-sm font-semibold ${tone.primary} ${TAP}`}>
            Done
          </button>
          <NoteMore surface={surface} items={[{ label: "Delete this note", danger: true, onSelect: () => {} }]} />
        </>
      }
      footer={<p className={`text-xs ${tone.dim}`}>Photo · Record</p>}
    >
      <p className={`text-sm ${tone.ink}`}>The note&apos;s page. This sample is for the top bar.</p>
    </NoteScreen>
  );
}
