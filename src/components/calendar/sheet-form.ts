import type { BlockPlace } from "@/lib/trips/blocks";
import { formatClock } from "@/lib/trips/format";
import type { Place } from "@/lib/trips/types";

// Shared by the Add a leg and Add an event sheets.

// The label is grey; the value inside it is ink, so it never reads as a placeholder.
export const fieldClass =
  "mt-0.5 w-full rounded-md border border-cal-field-line bg-cal-card px-2 py-1.5 text-base text-cal-ink sm:text-xs [@media(hover:none)]:min-h-11";
// Bigger on a phone, where the sheet is a drawer you hold in one hand.
export const labelClass = "block text-sm text-cal-ink-3 sm:text-[11px]";
export const mainButtonClass =
  "w-full rounded-md bg-brand py-1.5 text-sm font-semibold text-white disabled:opacity-60 sm:text-xs [@media(hover:none)]:min-h-11";

// When an action throws instead of answering (the network dropped, say).
export const FAILED = "Something went wrong. Try again, or reload the page.";

export const toClock = (min: number | null | undefined) => (min == null ? "" : formatClock(min));

/** "09:10" -> 550; undefined for anything else, an empty field included. */
export function toMin(value: string): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

/** A plan item's place, in the shape the actions take. */
export const toBlockPlace = (p: Place): BlockPlace => ({ name: p.label, placeId: p.placeId ?? null, lat: p.lat, lng: p.lng, town: p.town ?? null });

/** A picked place as clockLabel reads it. */
export const asPlace = (p: BlockPlace): Place => ({ label: p.name, lat: p.lat, lng: p.lng, town: p.town });
