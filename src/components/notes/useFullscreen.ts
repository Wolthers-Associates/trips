"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore, type RefObject } from "react";

// The browser's own full screen (the Fullscreen API), for the whole page: its bars and tabs go, the note keeps the
// screen. The whole page, not the note screen's box, so menus and the photo viewer, portaled onto the body, still show.
// Safari before 16.4 has only the webkit names. iPhone Safari has neither for a page: the button isn't shown there.
//
// The choice is remembered on the device: once Full screen is tapped, every note opens full screen, until Leave full
// screen is tapped. Leaving any other way (Escape, Safari's own control, the browser dropping it for a file picker)
// is for now only. A browser goes full screen only just after a tap: the tap that opened the note normally counts;
// where it doesn't (Safari, a note restored on reload), the first tap on the note does it.

type FullDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FullEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const EVENTS = ["fullscreenchange", "webkitfullscreenchange"] as const;

/** localStorage key: "1" while notes open full screen on this device. */
export const FULLSCREEN_KEY = "trips:note-fullscreen";

/** The Full screen button carries this attribute, so the first-tap catch-up leaves its tap to the button. */
const TOGGLE = "data-fullscreen-toggle";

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

function remembered(): boolean {
  try {
    return localStorage.getItem(FULLSCREEN_KEY) === "1";
  } catch {
    return false;
  }
}

function remember(on: boolean) {
  try {
    if (on) localStorage.setItem(FULLSCREEN_KEY, "1");
    else localStorage.removeItem(FULLSCREEN_KEY);
  } catch {
    // Storage off (a private window): the choice lasts this note only.
  }
}

/** A refusal (no tap just before, a policy) is not an error to show: the page simply stays as it was. */
function settle(run: (() => Promise<void> | void) | undefined, self: object): Promise<void> {
  if (!run) return Promise.resolve();
  try {
    return Promise.resolve(run.call(self)).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

function enter(): Promise<void> {
  const el = document.documentElement as FullEl;
  return settle(el.requestFullscreen ?? el.webkitRequestFullscreen, el);
}

function leave(): Promise<void> {
  const d = document as FullDoc;
  return settle(d.exitFullscreen ?? d.webkitExitFullscreen, d);
}

/**
 * Whether the page can go full screen, whether it is, and the button's toggle. On mount it goes full screen if that
 * was chosen on this device; if the browser says no, the first tap inside `area` (the note screen) tries again. Full
 * screen this hook entered is left when the component goes (the note closes); full screen something else entered is
 * left alone.
 */
export function useFullscreen(area?: RefObject<HTMLElement | null>): { supported: boolean; on: boolean; toggle: () => void } {
  const on = useSyncExternalStore(subscribe, isOn, () => false);
  const supported = useSyncExternalStore(never, canGo, () => false);
  const mine = useRef(false);
  // Waiting for a tap to go full screen with, after the browser said no on opening.
  const waiting = useRef(false);
  // The screen is up. Read when the browser answers, not when it was asked: React's development mode takes a screen
  // down and puts it straight back up once, and that pretend close must not undo the real full screen.
  const open = useRef(false);

  useEffect(() => {
    if (!on) mine.current = false;
  }, [on]);

  useEffect(() => {
    open.current = true;
    if (!canGo() || !remembered() || isOn()) return () => void (open.current = false);
    const go = () =>
      enter().then(() => {
        if (!isOn()) return;
        waiting.current = false;
        mine.current = true;
        // The note closed while the browser was answering.
        if (!open.current) void leave();
      });
    waiting.current = true;
    void go();
    const onTap = (e: Event) => {
      if (!waiting.current || !remembered()) return;
      if (isOn()) {
        waiting.current = false;
        return;
      }
      // The button's own tap goes through the toggle.
      if (e.target instanceof Element && e.target.closest(`[${TOGGLE}]`)) return;
      void go();
    };
    const el = area?.current;
    el?.addEventListener("click", onTap, true);
    return () => {
      open.current = false;
      waiting.current = false;
      el?.removeEventListener("click", onTap, true);
    };
  }, [area]);

  useEffect(
    () => () => {
      if (mine.current && isOn()) void leave();
    },
    [],
  );

  const toggle = useCallback(() => {
    waiting.current = false;
    if (isOn()) {
      remember(false);
      mine.current = false;
      void leave();
      return;
    }
    remember(true);
    mine.current = true;
    void enter().then(() => {
      if (!isOn()) mine.current = false;
    });
  }, []);

  return { supported, on, toggle };
}
