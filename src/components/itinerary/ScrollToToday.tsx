"use client";

import { useEffect } from "react";

/** How long a refresh keeps the reader's place. Later than this they are opening the trip again. */
export const KEEP_PLACE_MS = 30 * 60_000;

const placeKey = () => `trip-place:${window.location.pathname}`;

// Where this tab last was on the page: which day it was opened at, how far down, and when. Storage can be blocked.
function savePlace(day: string) {
  try {
    sessionStorage.setItem(placeKey(), JSON.stringify({ day, y: Math.round(window.scrollY), at: Date.now() }));
  } catch {}
}

/** The reader was part-way down the page a moment ago, on the same day: the browser puts them back there. */
function wasJustReading(day: string): boolean {
  try {
    const place = JSON.parse(sessionStorage.getItem(placeKey()) ?? "null");
    return place?.day === day && place.y > 0 && Date.now() - place.at < KEEP_PLACE_MS;
  } catch {
    return false;
  }
}

/**
 * Opens the trip page at today's card, once. Phones reload a tab that sat in the background, so a reload opens at
 * today too, except a quick refresh part-way down the page. Back and forward keep the browser's place.
 */
export default function ScrollToToday({ day }: { day: string | null }) {
  useEffect(() => {
    if (!day) return;
    const nav = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    if (nav !== "back_forward" && !(nav === "reload" && wasJustReading(day))) {
      document.querySelector(`[data-day="${day}"]`)?.scrollIntoView({ block: "start" });
    }

    const save = () => savePlace(day);
    const saveIfHidden = () => document.visibilityState === "hidden" && save();
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", saveIfHidden);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", saveIfHidden);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount
  }, []);
  return null;
}
