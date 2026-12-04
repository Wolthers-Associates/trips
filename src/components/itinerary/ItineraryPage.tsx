import Image from "next/image";
import Link from "next/link";
import { dayCountLine, driveDetail, driveHeadline, statusLabel, visitDuration } from "@/lib/trips/describe";
import { formatClock, formatDayDate, formatShortDate, tripDays } from "@/lib/trips/format";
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
    status === "confirmed" ? "text-it-ok" : status === "declined" ? "text-it-no line-through" : "text-it-dim";
  return <span className={`whitespace-nowrap text-xs ${tone}`}>{statusLabel(status)}</span>;
}

function Row({ item, isStaff }: { item: PlanItem; isStaff: boolean }) {
  const time = item.startMin != null ? formatClock(item.startMin) : "";

  if (item.kind === "overnight") {
    return (
      <div className="flex items-center gap-3 bg-it-night p-3 md:gap-4 md:p-4">
        <div className="w-12 flex-shrink-0 md:w-16" />
        <p className="text-sm text-it-ink-2">{item.title}</p>
      </div>
    );
  }

  if (item.kind === "drive") {
    return (
      <div className="flex items-center gap-3 p-3 md:gap-4 md:p-4">
        <div className="w-12 flex-shrink-0 font-mono text-sm text-it-faint md:w-16">{time}</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-it-ink-2">{driveHeadline(item)}</p>
          <p className="text-xs text-it-faint">{driveDetail(item)}</p>
        </div>
      </div>
    );
  }

  const duration = item.kind === "visit" ? visitDuration(item) : null;
  const subline = item.subtitle ?? (item.kind === "visit" ? (item.place?.town ?? null) : null);
  return (
    <div className="flex items-start gap-3 p-3 md:gap-4 md:p-4">
      <div className="w-12 flex-shrink-0 font-mono text-sm text-it-time md:w-16">{time}</div>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h4 className={`text-sm text-it-ink ${item.kind === "visit" ? "font-semibold" : "font-medium"}`}>{item.title}</h4>
          {item.status && <StatusBadge status={item.status} />}
        </div>
        {(subline || duration || item.hostName) && (
          <p className="text-xs text-it-dim">
            {[[subline, duration && `(${duration})`].filter(Boolean).join(" "), item.hostName && `Hosted by ${item.hostName}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {isStaff && item.notes && <p className="mt-2 rounded border border-it-line bg-it-night p-2 text-xs text-it-ink-2">{item.notes}</p>}
        {isStaff && item.statusNote && <p className="mt-1 text-xs italic text-it-faint">{item.statusNote}</p>}
      </div>
    </div>
  );
}

function DayCard({ trip, day, index, items, isStaff, today }: {
  trip: TripView; day: string; index: number; items: PlanItem[]; isStaff: boolean; today: string;
}) {
  const status = day < today ? "past" : day === today ? "current" : "future";
  const header =
    status === "past" ? "bg-it-past" : status === "current" ? "bg-it-today" : "bg-it-day";
  const ring =
    status === "past" ? "" : status === "current" ? "ring-2 ring-it-today-ring" : "ring-2 ring-it-day-ring";
  const groups = trip.groups.filter((g) => items.some((i) => i.groupId === g.id));
  const split = groups.length > 1;

  return (
    <div
      data-day={day}
      className={`scroll-mt-11 border-0 border-it-line bg-it-card shadow-lg md:rounded-lg md:border ${ring}`}
    >
      <div className={`sticky top-11 z-30 flex h-11 items-center gap-2 whitespace-nowrap pl-3 text-white md:rounded-t-lg ${header}`}>
        <span className="grid h-6 place-items-center rounded-full border border-white/30 bg-white/20 px-2.5 text-xs font-semibold">
          {status === "current" ? "Today" : `Day ${index + 1}`}
        </span>
        <h3 className="text-sm font-semibold">
          {formatDayDate(day)}
          <span className="text-xs font-normal text-white/90"> · {dayCountLine(items)}</span>
        </h3>
        <a
          href={`/trips/${trip.key}/day/${day}`}
          aria-label="Add this day to your calendar"
          className="ml-auto grid h-11 w-11 flex-none place-items-center text-white hover:bg-white/10"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M16 3v4M8 3v4M3 10h18M12 13v5M9.5 15.5h5" />
          </svg>
        </a>
      </div>
      <div className={`divide-y divide-it-line md:overflow-hidden md:rounded-b-lg ${status === "past" ? "opacity-60" : ""}`}>
        {(split ? groups : [null]).map((group) => (
          <div key={group?.id ?? "all"}>
            {group && <p className="bg-it-night px-4 py-2 text-xs font-semibold uppercase tracking-wide text-it-gold">{group.name}</p>}
            <div className="divide-y divide-it-line">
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
    <div className="min-h-screen bg-it-page text-it-ink">
      <header className="sticky top-0 z-40">
        <div className="border-b border-it-head-line bg-it-head py-4 md:py-6">
          <div className="relative mx-auto flex max-w-7xl items-center justify-between px-4">
            <Link href={isStaff ? "/" : `/trips/${trip.key}`}>
              <Image src="/images/logos/wolthers-logo-off-white.svg" alt="Wolthers & Associates" width={150} height={32} priority unoptimized />
            </Link>
            <p className="absolute left-1/2 hidden -translate-x-1/2 text-lg font-semibold uppercase tracking-wider text-it-head-ink md:block">
              Trip Itinerary
            </p>
          </div>
        </div>
        <div className="border-b border-it-sub-line bg-it-sub shadow-lg">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-3 px-4 py-2">
            <p className="whitespace-nowrap text-sm text-it-sub-dim">{dayRange(trip.startDate, trip.endDate)}</p>
            <div className="text-it-sub-sep">|</div>
            <h2 className="min-w-0 truncate text-sm font-semibold text-it-sub-ink md:text-base">{trip.title}</h2>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-0 py-0 md:px-4 md:py-6">
        <div className="mx-4 mb-6 mt-4 rounded-lg border border-it-line bg-it-card p-4 shadow-sm md:mx-0 md:mt-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-it-rule pb-4">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-it-ink-2">Trip Key:</span>
              <span className="rounded bg-it-chip px-2 py-1 font-mono text-sm text-it-chip-ink">{trip.key}</span>
            </div>
            <Link href={`/trips/${trip.key}/calendar`} className="text-sm text-it-link hover:text-it-link-hover">
              Calendar view
            </Link>
          </div>
          {trip.description && <p className="mb-4 text-base font-medium leading-relaxed text-it-lead">{trip.description}</p>}
          <div className="space-y-1 text-sm">
            {trip.staff.length > 0 && (
              <p>
                <span className="mr-2 text-it-dim">Wolthers Staff:</span>
                <span className="text-it-ink-2">{trip.staff.map((s) => s.name).join(", ")}</span>
              </p>
            )}
            {trip.travellers.length > 0 && (
              <p>
                <span className="mr-2 text-it-dim">Guests:</span>
                <span className="text-it-ink-2">{trip.travellers.map((t) => t.name).join(", ")}</span>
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
            <div className="rounded-lg border border-it-line bg-it-card p-8 text-center text-it-dim">No visits scheduled yet</div>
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
            <p className="font-serif text-xl italic text-it-gold">End of Coffee Trip</p>
          </div>
        </div>
      </div>

      {children && (
        <div className="border-t border-it-line bg-it-card py-8 pb-24">
          <div className="mx-auto max-w-7xl px-0 md:px-4">{children}</div>
        </div>
      )}
    </div>
  );
}
