"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { todayIn } from "@/lib/trips/day-zone";

const PHONE = "(max-width: 600px)";
const query = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(PHONE) : null);

/** The phone calendar's width (600px and under). False on the server and where matchMedia doesn't exist. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const mq = query();
      mq?.addEventListener?.("change", changed);
      return () => mq?.removeEventListener?.("change", changed);
    },
    () => query()?.matches === true,
    () => false,
  );
}

export interface TripNow {
  day: string;
  min: number;
}

export function clockIn(timeZone: string, at = new Date()): TripNow {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at).split(":").map(Number);
  return { day: todayIn(timeZone, at), min: h * 60 + m };
}

/** The date and minute on the trip's clock, kept up to date. Null until the page runs in the browser. */
export function useTripNow(timeZone = "America/Sao_Paulo"): TripNow | null {
  const [now, setNow] = useState<TripNow | null>(null);
  useEffect(() => {
    const tick = () => setNow((was) => {
      const next = clockIn(timeZone);
      return was && was.day === next.day && was.min === next.min ? was : next;
    });
    tick();
    const timer = setInterval(tick, 15_000);
    // A phone stops timers while the page is in the background.
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [timeZone]);
  return now;
}
