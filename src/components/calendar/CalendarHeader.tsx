import { useRef } from "react";
import Link from "next/link";
import { formatDuration, formatKm, formatShortDate, STAGE_LABEL } from "@/lib/trips/format";
import type { TripView } from "@/lib/trips/types";
import { RenameKey, StageSelect } from "./StageControl";
import { DeleteTrip, RenameTrip } from "./TripControls";
import { useRevealBar } from "./useRevealBar";

// Defined beside the other trip formatting, so the dashboard can use it
// without pulling in the calendar's staff controls and their server actions.
export { STAGE_LABEL };

// One line from 1024px wide: the dates, then the title, give way (ellipsis)
// before anything wraps; the dates shrink ten times as fast, so the title stays
// readable, down to 24px ("T…"; the full text is in their tooltip). Only the
// open key or rename form may push the line onto a second one (the delete
// dialog is a portal, so it can't).
// At 600px and under, where the bar shows ☰, the header steps aside (display:
// contents) so its two rows belong to the calendar's card, which runs the whole
// page: ← Trips, the name and the key in a 44px row pinned to the top of the
// screen (--pin-title), then the dates over the stage and the two views, which
// scroll away and come back when the page scrolls up (useRevealBar). No room for Changed since sent there; Rename key and Delete trip
// live in ☰ (the calendar page passes them to AppBar). Above 600px the two
// wrappers are display: contents too, so their parts sit in the one line, put
// back in order by `order`: name, key, stage, then Changed since sent, the
// dates, and the views.
/** At 600px and under: one of the header's two views, sharing the line evenly. */
export const PHONE_BUTTON =
  "max-[600px]:flex max-[600px]:h-9 max-[600px]:flex-1 max-[600px]:items-center max-[600px]:justify-center max-[600px]:rounded-lg max-[600px]:px-2 max-[600px]:font-semibold";

export default function CalendarHeader({ trip, isStaff, actions }: { trip: TripView; isStaff: boolean; actions?: React.ReactNode }) {
  const meta = useRef<HTMLDivElement>(null);
  useRevealBar(meta);
  const drives = trip.items.filter((i) => i.kind === "drive");
  const km = drives.reduce((s, i) => s + (i.distanceM ?? 0), 0);
  const minutes = drives.reduce((s, i) => s + (i.durationS ?? 0), 0) / 60;
  const dates = `${formatShortDate(trip.startDate)} – ${formatShortDate(trip.endDate)}${km > 0 ? ` · ${formatKm(km)} · ${formatDuration(minutes)} driving` : ""}`;

  return (
    <div
      data-trip-header=""
      className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2 border-b border-cal-line px-3.5 py-2.5 lg:flex-nowrap lg:has-[form]:flex-wrap max-[600px]:contents"
    >
      {/* The band over it is the bar's green: while the row is pinned it fills any gap Safari's bounce opens above. */}
      <div
        data-trip-title=""
        className="contents max-[600px]:sticky max-[600px]:top-0 max-[600px]:z-30 max-[600px]:flex max-[600px]:min-h-11 max-[600px]:items-center max-[600px]:gap-2 max-[600px]:border-b max-[600px]:border-cal-line max-[600px]:bg-cal-card max-[600px]:px-3.5 max-[600px]:before:absolute max-[600px]:before:inset-x-0 max-[600px]:before:bottom-full max-[600px]:before:h-6 max-[600px]:before:bg-bar"
      >
        <Link href="/" className="flex-none whitespace-nowrap border-r border-cal-line py-1 pr-2.5 text-[13px] font-medium text-accent hover:underline">
          ← Trips
        </Link>
        <h1 title={trip.title} className="text-base font-semibold lg:min-w-0 lg:truncate max-[600px]:min-w-0 max-[600px]:truncate">{isStaff ? <RenameTrip tripKey={trip.key} title={trip.title} /> : trip.title}</h1>
        <span className="flex-none rounded-md bg-cal-chip px-2 py-0.5 font-mono text-xs text-accent">{trip.key}</span>
      </div>
      <div ref={meta} data-trip-meta="" className="contents max-[600px]:sticky max-[600px]:top-(--pin-bar) max-[600px]:z-[25] max-[600px]:bg-cal-card max-[600px]:flex max-[600px]:flex-col max-[600px]:gap-2 max-[600px]:border-b max-[600px]:border-cal-line max-[600px]:px-3.5 max-[600px]:py-2.5">
        <span title={dates} className="text-xs text-cal-ink-3 min-[601px]:order-2 lg:min-w-6 lg:shrink-[10] lg:truncate">
          {dates}
        </span>
        {trip.changedSinceSent && (
          <span className="flex-none whitespace-nowrap rounded-full bg-cal-meal px-2 py-0.5 text-[11px] text-cal-meal-ink min-[601px]:order-1 max-[600px]:hidden">Changed since sent</span>
        )}
        <div data-trip-controls="" className="contents max-[600px]:flex max-[600px]:items-center max-[600px]:gap-2">
          {isStaff ? (
            <StageSelect tripKey={trip.key} stage={trip.stage} />
          ) : (
            <span className="flex-none whitespace-nowrap rounded-full border border-cal-field-line px-2 py-0.5 text-[11px] text-cal-ink-2">{STAGE_LABEL[trip.stage]}</span>
          )}
          <div className="ml-auto flex flex-none items-center gap-3.5 whitespace-nowrap min-[601px]:order-3 max-[600px]:ml-0 max-[600px]:flex-1 max-[600px]:gap-2">
            {isStaff && (
              <span className="contents max-[600px]:hidden">
                <DeleteTrip tripKey={trip.key} title={trip.title} />
                <RenameKey tripKey={trip.key} />
              </span>
            )}
            <Link href={`/trips/${trip.key}`} className={`text-[13px] text-accent hover:underline ${PHONE_BUTTON} max-[600px]:border max-[600px]:border-cal-field-line max-[600px]:hover:no-underline`}>
              Itinerary<span className="max-[600px]:hidden"> view</span>
            </Link>
            {actions}
          </div>
        </div>
      </div>
    </div>
  );
}
