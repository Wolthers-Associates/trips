// Browser only. The note page's end of its live text (live-text.ts). What it returns changes when a take starts or
// stops and when points come in, not on every word: those are in `lines`, for the Live panel to listen to.
import { useEffect, useState, useSyncExternalStore } from "react";
import { createLiveText, type LiveStatus, type LiveText, type LiveTextState, type LiveWhere } from "./live-text";

const APART = "The recording isn't affected.";
export const LIVE_COPY: Record<Exclude<LiveStatus, "idle">, string> = {
  connecting: "Connecting…",
  listening: "Listening…",
  paused: `Live text paused: weak or no signal. It goes on by itself. ${APART}`,
  failed: `Live text isn't working right now. ${APART}`,
  unset: `Live text isn't set up on the server yet (Soniox key). ${APART}`,
  credit: `Live text is off: the Soniox account is out of credit. ${APART}`,
  unsupported: `Live text needs iPadOS or iOS 18.4 or later. ${APART}`,
};

export function useLiveTranscript(where: LiveWhere): LiveTextState & Pick<LiveText, "lines" | "onStream" | "setInto" | "remove" | "forget"> {
  const [live] = useState(createLiveText);
  useEffect(() => {
    live.at(where);
  });
  const state = useSyncExternalStore(live.state.subscribe, live.state.get, live.state.get);
  return { ...state, lines: live.lines, onStream: live.onStream, setInto: live.setInto, remove: live.remove, forget: live.forget };
}
