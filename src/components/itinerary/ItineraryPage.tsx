import Link from "next/link";
import { dayCountLine, driveDetail, driveHeadline, eventRange, legDayText, statusLabel, visitDuration } from "@/lib/trips/describe";
import { formatClock, formatDayDate, formatShortDate, formatShortWhen, tripDays } from "@/lib/trips/format";
import { tripTimeZone } from "@/lib/trips/time-zone";
import { tripToday } from "@/lib/trips/day-zone";
import { itemsOnDay } from "@/lib/trips/segments";
import { shortMealDriveIds } from "@/lib/planner/drives";

import { programmeRows } from "@/lib/trips/programme";
import { isLegKind, isPlaceKind, type PlanItem, type TripView } from "@/lib/trips/types";
import { scrollTarget } from "@/lib/trips/scroll-target";
import type { ThemePref } from "@/lib/prefs";
import { meetingAnchor } from "@/lib/notes/anchor";
import type { VisitNote } from "@/lib/notes/types";
import VisitNotes from "@/components/notes/VisitNotes";
import DayWeatherLine from "@/components/weather/DayWeatherLine";
import { WEATHER_CREDIT, type DayWeather } from "@/lib/weather/format";
import RouteMap from "./RouteMap";
import ScrollToToday from "./ScrollToToday";
import SubscribeMenu from "./SubscribeMenu";
import TripHeader, { type TripAccount } from "./TripHeader";

// A drive of under half an hour to a meal goes without saying.
function withoutShortMealDrives(dayItems: PlanItem[]): PlanItem[] {
  const quiet = shortMealDriveIds(dayItems);
  return dayItems.filter((i) => !quiet.has(i.id));
}

// Ported from wolthers-travel-app's trip page (TripInterface, TripActivities), reshaped since: the header
// (green bar, dates and title) scrolls away with the page and a 44px bar takes over at the top; then
// the trip key card, map and day cards, whose headers stick under that bar.

const KIND_ORDER: Record<PlanItem["kind"], number> = { drive: 0, meal: 0, visit: 0, other: 0, start: 0, stop: 0, finish: 0, overnight: 1, flight: 0, train: 0, event: 0 };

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

// A past day's rows are dimmed one by one, so the Notes under a visit stay full strength.
// A visit's suggested programme, for everyone who can see the trip (Daniel, 2026-12-08).
function ProgrammeList({ item }: { item: PlanItem }) {
  const rows = programmeRows(item.programme, item.startMin, item.endMin);
  if (!rows.length) return null;
  return (
    <div className="mt-2 border-t border-it-line pt-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-it-dim">Suggested programme</p>
      <ul className="mt-1 space-y-1">
        {rows.map((r) => (
          <li key={r.startMin} className="flex gap-2 text-xs">
            <span className="w-[5.5rem] flex-none font-mono text-it-faint">{formatClock(r.startMin)}–{formatClock(r.endMin)}</span>
            <span className="min-w-0 text-it-ink-2">
              {r.label}
              {r.person && <span className="block text-it-dim">with {r.person}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Row({ item, whole, isStaff, dim }: { item: PlanItem; whole: PlanItem; isStaff: boolean; dim: boolean }) {
  const time = item.startMin != null ? formatClock(item.startMin) : "";
  const fade = dim ? " opacity-60" : "";

  if (item.kind === "overnight") {
    return (
      <div className={`flex items-center gap-3 bg-it-night p-3 md:gap-4 md:p-4${fade}`}>
        <div className="w-12 flex-shrink-0 md:w-16" />
        <p className="text-sm text-it-ink-2">{item.title}</p>
      </div>
    );
  }

  if (item.kind === "drive") {
    return (
      <div className={`flex items-center gap-3 p-3 md:gap-4 md:p-4${fade}`}>
        <div className="w-12 flex-shrink-0 font-mono text-sm text-it-faint md:w-16">{time}</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-it-ink-2">{driveHeadline(item)}</p>
          <p className="text-xs text-it-faint">{driveDetail(item)}</p>
        </div>
      </div>
    );
  }

  if (isLegKind(item.kind)) {
    const { title, detail } = legDayText(item, whole);
    const clock = item.piece === "last" ? item.endMin : item.piece === "middle" ? null : item.startMin;
    return (
      <div className={`flex items-start gap-3 p-3 md:gap-4 md:p-4${fade}`}>
        <div className="w-12 flex-shrink-0 font-mono text-sm text-it-time md:w-16">{clock != null ? formatClock(clock) : ""}</div>
        <div className="min-w-0 flex-1">
          <h4 className={`text-sm text-it-ink ${detail ? "font-medium" : "font-normal text-it-ink-2"}`}>{title}</h4>
          {detail && <p className="text-xs text-it-dim">{detail}</p>}
        </div>
      </div>
    );
  }

  const duration = item.kind === "visit" ? visitDuration(item) : null;
  const subline = item.kind === "event" ? [item.subtitle, eventRange(item)].filter(Boolean).join(" · ") : item.subtitle ?? (item.kind === "visit" || isPlaceKind(item.kind) ? (item.place?.town ?? null) : null);
  return (
    <div className={`flex items-start gap-3 p-3 md:gap-4 md:p-4${fade}`}>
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
        {item.kind === "visit" && <ProgrammeList item={item} />}
        {isStaff && item.notes && <p className="mt-2 rounded border border-it-line bg-it-night p-2 text-xs text-it-ink-2">{item.notes}</p>}
        {isStaff && item.statusNote && <p className="mt-1 text-xs italic text-it-faint">{item.statusNote}</p>}
      </div>
    </div>
  );
}

/** What the Notes sections need; absent (link-only visitors) means none show. */
type NotesFor = { notes: Record<string, VisitNote[]>; writer: boolean; timeZone: string; draftOwner: string | null };

/** The trip's meeting notes, by day anchor (lib/notes/anchor.ts), and whether this reader writes them (staff). */
export type MeetingsFor = { tripId: string; notes: Record<string, VisitNote[]>; writer: boolean };

/**
 * A day has a Meetings part when it has meeting notes this reader may see, or, for staff, when it is today or
 * before: a meeting has happened or is happening, so a future day doesn't offer one.
 */
function hasMeetings(meetings: MeetingsFor | undefined, day: string, today: string): boolean {
  if (!meetings) return false;
  return (meetings.notes[meetingAnchor(meetings.tripId, day)]?.length ?? 0) > 0 || (meetings.writer && day <= today);
}

function DayCard({ trip, day, index, items, isStaff, today, first, last, weather, notes, meetings }: {
  weather?: DayWeather; trip: TripView; day: string; index: number; items: PlanItem[]; isStaff: boolean; today: string; first: boolean; last: boolean;
  notes?: NotesFor;
  meetings?: MeetingsFor;
}) {
  const status = day < today ? "past" : day === today ? "current" : "future";
  const header =
    status === "past" ? "bg-it-past" : status === "current" ? "bg-it-today" : "bg-it-day";
  const groups = trip.groups.filter((g) => items.some((i) => i.groupId === g.id));
  const split = groups.length > 1;
  const whole = (i: PlanItem) => trip.items.find((x) => x.id === i.id) ?? i;

  return (
    <div
      data-day={day}
      className="scroll-mt-11"
    >
      <div className={`sticky top-11 z-30 flex h-11 items-center gap-2 whitespace-nowrap pl-3 text-white ${first ? "md:rounded-t-lg " : ""}${header}`}>
        <span className="grid h-6 place-items-center rounded-full border border-white/30 bg-white/20 px-2.5 text-xs font-semibold">
          {status === "current" ? "Today" : `Day ${index + 1}`}
        </span>
        <h3 className="text-sm font-semibold">
          {formatDayDate(day)}
          <span className={`text-xs font-normal text-white/90${weather ? " hidden sm:inline" : ""}`}> · {dayCountLine(items)}</span>
        </h3>
        {weather && (
          <div className="min-w-0 whitespace-nowrap text-xs text-white/90">
            <DayWeatherLine weather={weather} />
          </div>
        )}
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
      {/* clip, not hidden: hidden makes a scroll box, and a note editor's sticky toolbar would stick to it. */}
      <div className={`divide-y divide-it-line ${last ? "md:overflow-clip md:rounded-b-lg" : ""}`}>
        {(split ? groups : [null]).map((group) => (
          <div key={group?.id ?? "all"}>
            {group && (
              <p className={`bg-it-night px-4 py-2 text-xs font-semibold uppercase tracking-wide text-it-gold${status === "past" ? " opacity-60" : ""}`}>
                {group.name}
              </p>
            )}
            <div className="divide-y divide-it-line">
              {items
                .filter((i) => !group || i.groupId === group.id)
                .map((i) =>
                  notes && i.kind === "visit" && i.companyId ? (
                    // Full width on a phone, for one-handed writing; under the visit's title from md up.
                    <div key={i.id}>
                      <Row item={i} whole={whole(i)} isStaff={isStaff} dim={status === "past"} />
                      <div className="px-3 pb-3 md:pb-4 md:pl-24 md:pr-4">
                        <VisitNotes
                          key={i.id}
                          itemId={i.id}
                          tripKey={trip.key}
                          initial={notes.notes[i.id] ?? []}
                          canWrite={notes.writer}
                          surface="trip"
                          timeZone={i.zone ?? notes.timeZone}
                          crop={isStaff ? { visitDay: i.day, companyName: i.title } : undefined}
                          headingLevel={5}
                          draftOwner={notes.draftOwner}
                          visit={{ title: i.title, when: formatShortWhen(i.day, i.startMin, i.endMin) }}
                        />
                      </div>
                    </div>
                  ) : (
                    <Row key={i.id} item={i} whole={whole(i)} isStaff={isStaff} dim={status === "past"} />
                  ),
                )}
            </div>
          </div>
        ))}
        {notes && meetings && hasMeetings(meetings, day, today) && (
          // Notes outside the visits: in the car, over dinner, between meetings. Lined up with the visits' text from md up.
          <div className="px-3 py-3 md:py-4 md:pl-24 md:pr-4">
            <VisitNotes
              itemId={meetingAnchor(meetings.tripId, day)}
              tripKey={trip.key}
              initial={meetings.notes[meetingAnchor(meetings.tripId, day)] ?? []}
              canWrite={meetings.writer}
              surface="trip"
              timeZone={notes.timeZone}
              headingLevel={4}
              draftOwner={notes.draftOwner}
              visit={{ title: "Meeting", when: formatDayDate(day) }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default function ItineraryPage({ trip, isStaff, account = null, theme = "auto", weather, notes, noteWriter = false, draftOwner = null, meetings, children }: {
  trip: TripView; isStaff: boolean; account?: TripAccount | null; theme?: ThemePref; weather?: Record<string, DayWeather>;
  /** Notes by visit, for staff and signed-in clients only; absent means no Notes section. */
  notes?: Record<string, VisitNote[]>;
  noteWriter?: boolean;
  /** Whose drafts a composer keeps on this device (an opaque id from the server); none without it. */
  draftOwner?: string | null;
  /** Meeting notes by day, for the same readers as notes; absent means no Meetings parts. */
  meetings?: MeetingsFor;
  children?: React.ReactNode;
}) {
  // Day numbers follow the trip's calendar (as in the email), even when a day has nothing planned.
  const calendar = tripDays(trip.startDate, trip.endDate);
  const dayNumber = (day: string, fallback: number) => (calendar.includes(day) ? calendar.indexOf(day) : fallback);
  const timeZone = tripTimeZone(trip);
  const today = tripToday(trip, timeZone);
  // The planned days, and the days with meeting notes. Staff get today's card during the trip, plan or not, for a meeting note.
  const meetingDays =
    notes && meetings
      ? [
          ...calendar.filter((d) => meetings.notes[meetingAnchor(meetings.tripId, d)]?.length),
          ...(meetings.writer && calendar.includes(today) ? [today] : []),
        ]
      : [];
  const days = [...new Set([...trip.items.flatMap((i) => (i.endDay ? tripDays(i.day, i.endDay) : [i.day])), ...meetingDays])].sort();
  const notesFor = notes ? { notes, writer: noteWriter, timeZone, draftOwner } : undefined;
  const hasMap = trip.items.some((i) => i.place) || trip.items.some((i) => i.polyline);

  return (
    <div className="min-h-screen bg-it-page text-it-ink">
      <TripHeader dates={dayRange(trip.startDate, trip.endDate)} title={trip.title} account={account} theme={theme} />
      <ScrollToToday day={scrollTarget(days, today, trip.startDate, trip.endDate)} />

      <div className="mx-auto max-w-7xl px-0 py-0 md:px-4 md:py-6">
        {account && (
          <div className="px-4 pt-3.5 md:px-0 md:pt-0">
            <Link href="/" className="text-[13px] font-medium text-it-link hover:text-it-link-hover">
              ← All trips
            </Link>
          </div>
        )}
        <div className="mb-6 mt-4 px-4 py-4 md:mt-0 md:rounded-lg md:border md:border-it-line md:bg-it-card md:p-4 md:shadow-sm">
          <div className="relative mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-it-rule pb-4">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-it-ink-2">Trip Key:</span>
              <span className="rounded bg-it-chip px-2 py-1 font-mono text-sm text-it-chip-ink">{trip.key}</span>
            </div>
            <div className="flex items-center gap-4">
              <SubscribeMenu tripKey={trip.key} />
              <Link href={`/trips/${trip.key}/calendar`} className="text-sm text-it-link hover:text-it-link-hover">
                Calendar view
              </Link>
            </div>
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

        <div className="mb-12">
          <div className="border-it-line bg-it-card shadow-lg md:rounded-lg md:border">
          {days.length === 0 && (
            <div className="p-8 text-center text-it-dim">No visits scheduled yet</div>
          )}
          {days.map((day, i) => (
            <DayCard
              key={day}
              trip={trip}
              day={day}
              index={dayNumber(day, i)}
              items={withoutShortMealDrives(itemsOnDay(trip.items, day)).sort(byTime)}
              isStaff={isStaff}
              today={today}
              first={i === 0}
              last={i === days.length - 1}
              weather={weather?.[day]}
              notes={notesFor}
              meetings={meetings}
            />
          ))}
          {weather && Object.keys(weather).length > 0 && (
            <p className="border-t border-it-line px-4 py-3 text-center text-xs text-it-faint">{WEATHER_CREDIT}</p>
          )}
          </div>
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
