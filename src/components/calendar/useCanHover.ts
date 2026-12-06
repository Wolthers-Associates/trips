import { useSyncExternalStore } from "react";

const QUERY = "(hover: hover)";

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

const snapshot = () => (typeof window === "undefined" || typeof window.matchMedia !== "function" ? true : window.matchMedia(QUERY).matches);

// True where the main pointer can hover (mouse, trackpad). Assumed true on the server and where matchMedia is missing.
export function useCanHover(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}
