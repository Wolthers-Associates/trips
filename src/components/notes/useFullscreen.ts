"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

// The browser's own full screen (the Fullscreen API), for the whole page: its bars and tabs go, the note keeps the
// screen. The whole page, not the note screen's box, so menus and the photo viewer, portaled onto the body, still show.
// Safari before 16.4 has only the webkit names. iPhone Safari has neither for a page: the button isn't shown there.

type FullDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FullEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const EVENTS = ["fullscreenchange", "webkitfullscreenchange"] as const;

function subscribe(onChange: () => void) {
  for (const e of EVENTS) document.addEventListener(e, onChange);
  return () => {
    for (const e of EVENTS) document.removeEventListener(e, onChange);
  };
}

const isOn = () => {
  const d = document as FullDoc;
  return Boolean(d.fullscreenElement ?? d.webkitFullscreenElement);
};

const canGo = () => {
  const d = document as FullDoc;
  const el = d.documentElement as FullEl;
  return Boolean((d.fullscreenEnabled || d.webkitFullscreenEnabled) && (el.requestFullscreen || el.webkitRequestFullscreen));
};

const never = () => () => {};

/** A refusal (no user gesture, a policy) is not an error to show: the page simply stays as it was. */
function settle(run: (() => Promise<void> | void) | undefined, self: object): Promise<void> {
  if (!run) return Promise.resolve();
  try {
    return Promise.resolve(run.call(self)).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

function leave(): Promise<void> {
  const d = document as FullDoc;
  return settle(d.exitFullscreen ?? d.webkitExitFullscreen, d);
}

/**
 * Whether the page can go full screen, whether it is, and a toggle. Full screen this hook entered is left when the
 * component goes (the note closes); full screen something else entered is left alone.
 */
export function useFullscreen(): { supported: boolean; on: boolean; toggle: () => void } {
  const on = useSyncExternalStore(subscribe, isOn, () => false);
  const supported = useSyncExternalStore(never, canGo, () => false);
  const mine = useRef(false);

  useEffect(() => {
    if (!on) mine.current = false;
  }, [on]);

  useEffect(
    () => () => {
      if (mine.current && isOn()) void leave();
    },
    [],
  );

  const toggle = useCallback(() => {
    if (isOn()) {
      mine.current = false;
      void leave();
      return;
    }
    const el = document.documentElement as FullEl;
    mine.current = true;
    void settle(el.requestFullscreen ?? el.webkitRequestFullscreen, el).then(() => {
      if (!isOn()) mine.current = false;
    });
  }, []);

  return { supported, on, toggle };
}
