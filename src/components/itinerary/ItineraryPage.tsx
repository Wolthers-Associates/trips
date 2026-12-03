import Image from "next/image";
import Link from "next/link";
import { driveDetail, driveHeadline, statusLabel, visitDuration } from "@/lib/trips/describe";
import { formatClock, formatShortDate, tripDays } from "@/lib/trips/format";
import { todayIn, tripTimeZone } from "@/lib/trips/time-zone";
import type { PlanItem, TripView } from "@/lib/trips/types";
import RouteMap from "./RouteMap";

// Ported from wolthers-travel-app's trip page (TripInterface, TripHeader,
// TripActivities): dark page, green header with "Trip Itinerary", navy
// sub-bar with dates and title, trip key card, map, green day cards.

const KIND_ORDER: Record<PlanItem["kind"], number> = { drive: 0, meal: 0, visit: 0, other: 0, overnight: 1 };

function byTime(a: PlanItem, b: PlanItem) {
  return (
    KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
    (a.startMin ?? 9999) - (b.startMin ?? 9999) ||
    a.sort - b.sort
  );
}

function dayRange(start: string, end: string) {
  const short = (d: string) => formatShortDate(d).split(" ").slice(1).join(" ");
  return `${short(start)} - ${short(end)}`;
}

function StatusBadge({ status }: { status: NonNullable<PlanItem["status"]> }) {
  const tone =
    status === "confirmed" ? "text-emerald-400" : status === "declined" ? "text-red-400 line-through" : "text-gray-400";
  return <span className={`whitespace-nowrap text-xs ${tone}`}>{statusLabel(status)}</span>;
}

function Row({ item, isStaff }: { item: PlanItem; isStaff: boolean }) {
  const time = item.startMin != null ? formatClock(item.startMin) : "";

  if (item.kind === "overnight") {
    return (
      <div className="flex items-center gap-3 bg-[#111111] p-3 md:gap-4 md:p-4">
        <div className="w-12 flex-shrink-0 md:w-16" />
        <p className="text-sm text-gray-300">{item.title}</p>
      </div>
    );
  }

  if (item.kind === "drive") {
    return (
      <div className="flex items-center gap-3 p-3 md:gap-4 md:p-4">
        <div className="w-12 flex-shrink-0 font-mono text-sm text-gray-500 md:w-16">{time}</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-gray-300">{driveHeadline(item)}</p>
          <p className="text-xs text-gray-500">{driveDetail(item)}</p>
        </div>
      </div>
    );
  }

  const duration = item.kind === "visit" ? visitDuration(item) : null;
  const subline = item.subtitle ?? (item.kind === "visit" ? (item.place?.town ?? null) : null);
  return (
    <div className="flex items-start gap-3 p-3 md:gap-4 md:p-4">
      <div className="w-12 flex-shrink-0 font-mono text-sm text-emerald-400 md:w-16">{time}</div>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h4 className={`text-sm text-white ${item.kind === "visit" ? "font-semibold" : "font-medium"}`}>{item.title}</h4>
          {item.status && <StatusBadge status={item.status} />}
        </div>
        {(subline || duration) && (
          <p className="text-xs text-gray-400">
            {[subline, duration && `(${duration})`].filter(Boolean).join(" ")}
          </p>
        )}
        {isStaff && item.notes && <p className="mt-2 rounded border border-[#2a2a2a] bg-[#111111] p-2 text-xs text-gray-300">{item.notes}</p>}
        {isStaff && item.statusNote && <p className="mt-1 text-xs italic text-gray-500">{item.statusNote}</p>}
      </div>
    </div>
  );
}

function DayCard({ trip, day, index, items, isStaff, today }: {
  trip: TripView; day: string; index: number; items: PlanItem[]; isStaff: boolean; today: string;
}) {
  const status = day < today ? "past" : day === today ? "current" : "future";
  const header =
    status === "past" ? "bg-gray-500" : status === "current" ? "bg-amber-600" : "bg-emerald-600";
  const ring =
    status === "past" ? "opacity-80" : status === "current" ? "ring-2 ring-amber-500/50" : "ring-2 ring-emerald-500/30";
  const groups = trip.groups.filter((g) => items.some((i) => i.groupId === g.id));
  const split = groups.length > 1;
  const count = items.filter((i) => i.kind !== "drive" && i.kind !== "overnight").length;

  return (
    <div className={`overflow-hidden border-0 border-[#2a2a2a] bg-[#1a1a1a] shadow-lg md:rounded-lg md:border ${ring}`}>
      <div className={`flex items-center justify-between border-b border-[#2a2a2a] px-3 py-3 text-white md:px-6 ${header}`}>
        <div className="flex items-center gap-2 md:gap-3">
          <div className="flex h-6 w-12 items-center justify-center rounded-full border border-white/30 bg-white/20 md:h-8 md:w-16">
            <span className="text-xs font-semibold">Day {index + 1}</span>
          </div>
          <div>
            <h3 className="text-sm font-semibold">{formatShortDate(day)}</h3>
            <p className="text-xs text-white/80">
              {count} {count === 1 ? "activity" : "activities"}
            </p>
          </div>
        </div>
        <a href={`/trips/${trip.key}/day/${day}`} className="rounded bg-white/15 px-2 py-1 text-xs font-medium hover:bg-white/25">
          Add Day to Calendar
        </a>
      </div>
      <div className="divide-y divide-[#2a2a2a]">
        {(split ? groups : [null]).map((group) => (
          <div key={group?.id ?? "all"}>
            {group && <p className="bg-[#111111] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-amber-400">{group.name}</p>}
            <div className="divide-y divide-[#2a2a2a]">
              {items
                .filter((i) => !group || i.groupId === group.id)
                .map((i) => (
                  <Row key={i.id} item={i} isStaff={isStaff} />
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ItineraryPage({ trip, isStaff, children }: { trip: TripView; isStaff: boolean; children?: React.ReactNode }) {
  const days = [...new Set(trip.items.map((i) => i.day))].sort();
  // Day numbers follow the trip's calendar (as in the email), even when a day has nothing planned.
  const calendar = tripDays(trip.startDate, trip.endDate);
  const dayNumber = (day: string, fallback: number) => (calendar.includes(day) ? calendar.indexOf(day) : fallback);
  const today = todayIn(tripTimeZone(trip));
  const hasMap = trip.items.some((i) => i.place) || trip.items.some((i) => i.polyline);

  return (
    <div className="min-h-screen bg-[#212121] text-white [color-scheme:light]">
      <header className="sticky top-0 z-40">
        <div className="border-b border-emerald-800/60 bg-emerald-900 py-4 md:py-6">
          <div className="relative mx-auto flex max-w-7xl items-center justify-between px-4">
            <Link href={isStaff ? "/" : `/trips/${trip.key}`}>
              <Image src="/images/logos/wolthers-logo-off-white.svg" alt="Wolthers & Associates" width={150} height={32} priority unoptimized />
            </Link>
            <p className="absolute left-1/2 hidden -translate-x-1/2 text-lg font-semibold uppercase tracking-wider text-amber-400 md:block">
              Trip Itinerary
            </p>
          </div>
        </div>
        <div className="border-b border-[#2a3530] bg-[#1E293B] shadow-lg">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-3 px-4 py-2">
            <p className="whitespace-nowrap text-sm text-amber-300/80">{dayRange(trip.startDate, trip.endDate)}</p>
            <div className="text-amber-300/60">|</div>
            <h2 className="min-w-0 truncate text-sm font-semibold text-amber-400 md:text-base">{trip.title}</h2>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-0 py-0 md:px-4 md:py-6">
        <div className="mx-4 mb-6 mt-4 rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] p-4 shadow-sm md:mx-0 md:mt-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-gray-600 pb-4">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-300">Trip Key:</span>
              <span className="rounded bg-[#2a2a2a] px-2 py-1 font-mono text-sm text-gray-200">{trip.key}</span>
            </div>
            <Link href={`/trips/${trip.key}/calendar`} className="text-sm text-emerald-400 hover:text-emerald-300">
              Calendar view
            </Link>
          </div>
          {trip.description && <p className="mb-4 text-base font-medium leading-relaxed text-gray-200">{trip.description}</p>}
          <div className="space-y-1 text-sm">
            {trip.staff.length > 0 && (
              <p>
                <span className="mr-2 text-gray-400">Wolthers Staff:</span>
                <span className="text-gray-300">{trip.staff.map((s) => s.name).join(", ")}</span>
              </p>
            )}
            {trip.travellers.length > 0 && (
              <p>
                <span className="mr-2 text-gray-400">Guests:</span>
                <span className="text-gray-300">{trip.travellers.map((t) => t.name).join(", ")}</span>
              </p>
            )}
          </div>
        </div>

        {hasMap && (
          <div className="mb-6">
            <RouteMap items={trip.items} start={trip.startPlace} />
          </div>
        )}

        <div className="mb-12 space-y-4 md:space-y-6">
          {days.length === 0 && (
            <div className="rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] p-8 text-center text-gray-400">No activities scheduled yet</div>
          )}
          {days.map((day, index) => (
            <DayCard
              key={day}
              trip={trip}
              day={day}
              index={dayNumber(day, index)}
              items={trip.items.filter((i) => i.day === day).sort(byTime)}
              isStaff={isStaff}
              today={today}
            />
          ))}
          <div className="flex justify-center py-8">
            <p className="font-serif text-xl italic text-amber-400">End of Coffee Trip</p>
          </div>
        </div>
      </div>

      {children && (
        <div className="border-t border-[#2a2a2a] bg-[#1a1a1a] py-8 pb-24">
          <div className="mx-auto max-w-7xl px-0 md:px-4">{children}</div>
        </div>
      )}
    </div>
  );
}
