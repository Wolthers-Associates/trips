import Link from "next/link";
import { formatDuration, formatKm, formatShortDate } from "@/lib/trips/format";
import type { TripStage, TripView } from "@/lib/trips/types";

export const STAGE_LABEL: Record<TripStage, string> = {
  draft: "Draft",
  sent: "Sent to client",
  approved: "Approved",
  confirmed: "Confirmed",
};

export default function CalendarHeader({ trip, actions }: { trip: TripView; actions?: React.ReactNode }) {
  const drives = trip.items.filter((i) => i.kind === "drive");
  const km = drives.reduce((s, i) => s + (i.distanceM ?? 0), 0);
  const minutes = drives.reduce((s, i) => s + (i.durationS ?? 0), 0) / 60;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#eee] px-4 py-3">
      <h1 className="text-base font-semibold">{trip.title}</h1>
      <span className="rounded-md bg-[#f2f4f1] px-2 py-0.5 font-mono text-xs text-[#2D5A47]">{trip.key}</span>
      <span className="rounded-full border border-[#ddd] px-2 py-0.5 text-[11px] text-[#555]">{STAGE_LABEL[trip.stage]}</span>
      {trip.changedSinceSent && (
        <span className="rounded-full bg-[#fdf3e1] px-2 py-0.5 text-[11px] text-[#6b5320]">Changed since sent</span>
      )}
      <span className="text-xs text-[#777]">
        {formatShortDate(trip.startDate)} – {formatShortDate(trip.endDate)}
        {km > 0 && ` · ${formatKm(km)} · ${formatDuration(minutes)} driving`}
      </span>
      <div className="ml-auto flex items-center gap-3">
        <Link href={`/trips/${trip.key}`} className="text-sm text-[#2D5A47] hover:underline">
          Itinerary view
        </Link>
        {actions}
      </div>
    </div>
  );
}
