import { useEffect, useRef, useState } from "react";
import { fitPxPerHour, GRID } from "@/lib/planner/layout";

const DESKTOP = "(min-width: 1024px)";

// Measures the element behind the returned ref and returns the hour scale that
// fits the day into it. On desktop widths only; elsewhere, before the first
// measurement, and where ResizeObserver/matchMedia don't exist, it stays at
// GRID.pxPerHour.
export function useHourScale(hours: { fromHour: number; toHour: number } = GRID): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const { fromHour, toHour } = hours;
  const [px, setPx] = useState<number>(GRID.pxPerHour);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function" || typeof ResizeObserver === "undefined") return;
    const el = ref.current;
    if (!el) return;
    const mq = window.matchMedia(DESKTOP);
    const measure = () => {
      if (!mq.matches || el.clientHeight <= 0) setPx(GRID.pxPerHour);
      else setPx(fitPxPerHour(el.clientHeight, { fromHour, toHour }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    mq.addEventListener("change", measure);
    measure();
    return () => {
      observer.disconnect();
      mq.removeEventListener("change", measure);
    };
  }, [fromHour, toHour]);

  return [ref, px];
}
