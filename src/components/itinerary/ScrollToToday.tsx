"use client";

import { useEffect } from "react";

/** Opens the trip page at today's card, once, unless the browser is restoring a scroll position (reload, back/forward). */
export default function ScrollToToday({ day }: { day: string | null }) {
  useEffect(() => {
    if (!day) return;
    const nav = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    if (nav === "reload" || nav === "back_forward") return;
    document.querySelector(`[data-day="${day}"]`)?.scrollIntoView({ block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount
  }, []);
  return null;
}
