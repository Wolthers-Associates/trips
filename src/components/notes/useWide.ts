"use client";

import { useSyncExternalStore } from "react";

// The width from which the note screen shows its side column (NoteScreen's `side` is shown by CSS at the same width).
const QUERY = "(min-width: 900px)";

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

const snapshot = () => (typeof window === "undefined" || typeof window.matchMedia !== "function" ? true : window.matchMedia(QUERY).matches);

/** True at 900 px and wider: the sections go in a list beside the page, not in chips. Assumed true where matchMedia is missing. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}
