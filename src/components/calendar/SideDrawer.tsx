"use client";

import { useEffect, useState } from "react";
import type { PlanItem } from "@/lib/trips/types";
import type { FindPurpose } from "./FindPlacePanel";

// `leg` and `event` are sheets over the calendar (LegPanel, EventPanel); the drawer keeps the suppliers under them.
export type DrawerView =
  | { kind: "suppliers" }
  | { kind: "find"; purpose: FindPurpose }
  | { kind: "meal"; day: string; itemId: string; startMin: number; at?: { x: number; y: number } }
  | { kind: "leg"; day: string; startMin?: number; afterItemId?: string; afterTitle?: string; item?: PlanItem }
  | { kind: "event"; day: string; startMin: number; item?: PlanItem };

const KEY = "trips.calendar.drawer";

// Starts open and reads the saved choice in an effect, so server and browser agree.
export function useDrawerFolded(): [boolean, (folded: boolean) => void] {
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "folded") setFolded(true);
    } catch {}
  }, []);
  function set(value: boolean) {
    setFolded(value);
    try {
      localStorage.setItem(KEY, value ? "folded" : "open");
    } catch {}
  }
  return [folded, set];
}

// Full-height right column from 1024px; it pushes the week, never covers it.
// Folded, the content is hidden but stays mounted so ticked suppliers survive.
export default function SideDrawer({
  ref,
  folded,
  onFold,
  back,
  children,
}: {
  ref?: React.Ref<HTMLElement>;
  folded: boolean;
  onFold: (folded: boolean) => void;
  back: (() => void) | null;
  children: React.ReactNode;
}) {
  // The fold button: folded, a thin strip to open it again; open, a round handle on the panel's border, so the rows run edge to edge.
  return (
    <aside ref={ref} className={`flex w-full flex-col px-3 sm:px-0 lg:relative lg:h-full lg:flex-none lg:flex-row lg:border-l lg:border-cal-border lg:bg-cal-panel ${folded ? "lg:w-8" : "lg:w-[300px]"}`}>
      <button
        onClick={() => onFold(!folded)}
        aria-expanded={!folded}
        aria-label={folded ? "Open the side panel" : "Fold the side panel"}
        className={`hidden flex-none items-center justify-center text-cal-ink-3 hover:text-accent lg:flex ${folded ? "min-h-11 w-8" : "lg:absolute lg:left-0 lg:top-1/2 lg:z-10 lg:size-7 lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-full lg:border lg:border-cal-border lg:bg-cal-panel"}`}
      >
        {folded ? "‹" : "›"}
      </button>
      <div className={`flex min-w-0 flex-1 flex-col gap-3 lg:min-h-0 ${folded ? "lg:hidden" : ""}`}>
        {back && (
          <button onClick={back} className="self-start text-xs text-accent hover:underline lg:px-1 lg:pt-2 [@media(hover:none)]:min-h-11">
            ← Suppliers
          </button>
        )}
        <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-3">{children}</div>
      </div>
    </aside>
  );
}
