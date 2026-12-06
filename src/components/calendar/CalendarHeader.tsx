import Link from "next/link";
import { formatDuration, formatKm, formatShortDate, STAGE_LABEL } from "@/lib/trips/format";
import type { TripView } from "@/lib/trips/types";
import { RenameKey, StageSelect } from "./StageControl";
import { DeleteTrip, RenameTrip } from "./TripControls";

// Defined beside the other trip formatting, so the dashboard can use it
// without pulling in the calendar's staff controls and their server actions.
export { STAGE_LABEL };

// One line from 1024px wide: the dates, then the title, give way (ellipsis)
// before anything wraps; the dates shrink ten times as fast, so the title stays
// readable, down to 24px ("T…"; the full text is in their tooltip). Only the
// open key or rename form may push the line onto a second one (the delete
// dialog is a portal, so it can't). At 600px and under, where the bar shows ☰,
// Rename key and Delete trip live in that menu (the calendar page passes them
// to AppBar), and the two views share the last line as two even buttons.
/** At 600px and under: one of the header's two buttons, sharing the line evenly, tap-sized. */
export const PHONE_BUTTON = "max-[600px]:flex max-[600px]:min-h-11 max-[600px]:flex-1 max-[600px]:items-center max-[600px]:justify-center max-[600px]:rounded-lg max-[600px]:font-semibold";

export default function CalendarHeader({ trip, isStaff, actions }: { trip: TripView; isStaff: boolean; actions?: React.ReactNode }) {
  const drives = trip.items.filter((i) => i.kind === "drive");
  const km = drives.reduce((s, i) => s + (i.distanceM ?? 0), 0);
  const minutes = drives.reduce((s, i) => s + (i.durationS ?? 0), 0) / 60;
  const dates = `${formatShortDate(trip.startDate)} – ${formatShortDate(trip.endDate)}${km > 0 ? ` · ${formatKm(km)} · ${formatDuration(minutes)} driving` : ""}`;

  return (
    <div className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2 border-b border-cal-line px-3.5 py-2.5 lg:flex-nowrap lg:has-[form]:flex-wrap">
      <Link href="/" className="flex-none whitespace-nowrap border-r border-cal-line py-1 pr-2.5 text-[13px] font-medium text-accent hover:underline">
        ← Trips
      </Link>
      <h1 title={trip.title} className="text-base font-semibold lg:min-w-0 lg:truncate">{isStaff ? <RenameTrip tripKey={trip.key} title={trip.title} /> : trip.title}</h1>
      <span className="flex-none rounded-md bg-cal-chip px-2 py-0.5 font-mono text-xs text-accent">{trip.key}</span>
      {isStaff ? (
        <StageSelect tripKey={trip.key} stage={trip.stage} />
      ) : (
        <span className="flex-none whitespace-nowrap rounded-full border border-cal-field-line px-2 py-0.5 text-[11px] text-cal-ink-2">{STAGE_LABEL[trip.stage]}</span>
      )}
      {trip.changedSinceSent && (
        <span className="flex-none whitespace-nowrap rounded-full bg-cal-meal px-2 py-0.5 text-[11px] text-cal-meal-ink">Changed since sent</span>
      )}
      <span title={dates} className="text-xs text-cal-ink-3 lg:min-w-6 lg:shrink-[10] lg:truncate">
        {dates}
      </span>
      <div className="ml-auto flex flex-none items-center gap-3.5 whitespace-nowrap max-[600px]:ml-0 max-[600px]:w-full max-[600px]:gap-2">
        {isStaff && (
          <span className="contents max-[600px]:hidden">
            <DeleteTrip tripKey={trip.key} title={trip.title} />
            <RenameKey tripKey={trip.key} />
          </span>
        )}
        <Link href={`/trips/${trip.key}`} className={`text-[13px] text-accent hover:underline ${PHONE_BUTTON} max-[600px]:border max-[600px]:border-cal-field-line max-[600px]:hover:no-underline`}>
          Itinerary view
        </Link>
        {actions}
      </div>
    </div>
  );
}
