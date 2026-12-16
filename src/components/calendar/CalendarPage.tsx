"use client";

import { useState } from "react";
import { makeDefaultIntro } from "@/lib/email/overview";
import { gridHours } from "@/lib/planner/layout";
import type { SupplierSuggestion } from "@/lib/suppliers/suggest";
import type { TripView } from "@/lib/trips/types";
import { WEATHER_CREDIT, type DayWeather } from "@/lib/weather/format";
import CalendarHeader, { PHONE_BUTTON } from "./CalendarHeader";
import DndCalendar from "./DndCalendar";
import EmailOverviewDialog from "./EmailOverviewDialog";
import PeopleDialog from "./PeopleDialog";
import { useHourScale } from "./useHourScale";
import WeekGrid from "./WeekGrid";

const swatch = "h-[9px] w-[9px] flex-none rounded-[2px] border";
const LEGEND: { label: string; swatch: string }[] = [
  { label: "Visit, confirmed", swatch: `${swatch} border-cal-swatch-line bg-cal-visit` },
  { label: "Visit, awaiting supplier", swatch: `${swatch} border-dashed border-accent` },
  { label: "Drive", swatch: `${swatch} border-cal-swatch-line bg-cal-drive` },
  { label: "Meal", swatch: `${swatch} border-cal-swatch-line bg-cal-meal` },
  { label: "Pick up, stop, drop off", swatch: `${swatch} border-cal-swatch-line bg-cal-card` },
];

// Clients and link visitors: the same calendar, read-only, without the side panel.
function ReadOnlyCalendar({ trip, weather, timeZone }: { trip: TripView; weather?: Record<string, DayWeather>; timeZone?: string }) {
  const hours = gridHours(trip.items);
  const [bodyRef, pxPerHour] = useHourScale(hours);
  return (
    <div className="pb-3 sm:p-3 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:pb-0">
      <WeekGrid trip={trip} pxPerHour={pxPerHour} hours={hours} bodyRef={bodyRef} weather={weather} timeZone={timeZone} />
    </div>
  );
}

// From 1024px wide the page is exactly the window's height and nothing scrolls
// it: bar, header line, calendar (which takes what's left), legend. Each level
// down to WeekGrid passes that height on (flex-1 / min-h-0 / h-full). Narrower,
// the page scrolls as before. At 600px and under the bar scrolls away with the
// page, and the trip's name, the day names and the hotel row stay pinned
// (data-pins); the card leaves its overflow visible there, as anything that clips
// would hold the pinned rows in. The bar paints over the title row's green band (z-30),
// which reaches up over its bottom edge. Staff have the supplier list in a sheet at the
// bottom (SupplierSheet): the page leaves room under the legend for its peek
// (--peek-h, which the sheet sets here), so nothing ends up hidden behind it.
export default function CalendarPage({
  trip,
  isStaff,
  suggestions = [],
  weather,
  bar,
  timeZone,
}: {
  trip: TripView;
  isStaff: boolean;
  suggestions?: SupplierSuggestion[];
  weather?: Record<string, DayWeather>;
  bar: React.ReactNode;
  /** The trip's clock (tripTimeZone, worked out on the server), for note times. */
  timeZone?: string;
}) {
  const [emailOpen, setEmailOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  // Everyone travelling or copied, once each; the greeting names only those travelling.
  const recipientEmails = [...new Set([...trip.travellers, ...trip.copied].flatMap((t) => (t.email ? [t.email] : [])))];
  const firstNames = trip.travellers.map((t) => t.name.split(" ")[0]);
  return (
    <div
      data-pins=""
      className="flex min-h-screen flex-col bg-cal-page text-cal-ink lg:h-dvh lg:min-h-0 lg:overflow-hidden max-[600px]:pb-(--peek-h) max-[600px]:[&>:is(nav,header)]:relative max-[600px]:[&>:is(nav,header)]:z-[31]"
    >
      {/* Alone in a fragment: an element the server page made, rendered among these
          siblings, makes React warn for a missing key in development. */}
      <>{bar}</>
      <main className="flex flex-1 flex-col sm:p-3 md:p-6 lg:min-h-0 lg:px-4 lg:pb-0 lg:pt-3">
        {/* On a phone no frame and no margin: the calendar runs edge to edge under the bar. */}
        <div className="flex flex-1 flex-col overflow-hidden bg-cal-card max-[600px]:overflow-visible sm:rounded-xl sm:border sm:border-cal-border lg:min-h-0 lg:rounded-b-none lg:border-b-0">
          <CalendarHeader
            trip={trip}
            isStaff={isStaff}
            actions={
              isStaff && (
                <>
                  <button
                    onClick={() => setPeopleOpen(true)}
                    className={`rounded-lg border border-cal-field-line px-3 py-1.5 text-[13px] font-semibold text-cal-ink ${PHONE_BUTTON}`}
                  >
                    People
                  </button>
                  <button onClick={() => setEmailOpen(true)} className={`rounded-lg bg-brand px-3 py-1.5 text-[13px] font-semibold text-white ${PHONE_BUTTON}`}>
                    Email<span className="max-[600px]:hidden"> overview</span>
                  </button>
                </>
              )
            }
          />
          <div className="flex min-h-0 flex-1 flex-col">
            {isStaff ? <DndCalendar trip={trip} suggestions={suggestions} weather={weather} timeZone={timeZone} /> : <ReadOnlyCalendar trip={trip} weather={weather} timeZone={timeZone} />}
          </div>
        </div>
      </main>
      <ul
        aria-label="Legend"
        className="m-0 flex min-h-6 flex-none list-none flex-wrap items-center gap-x-4 gap-y-1 border-t border-cal-border bg-cal-card px-4 py-1 text-[10.5px] text-cal-ink-2 lg:h-6 lg:flex-nowrap lg:overflow-x-auto lg:py-0"
      >
        {LEGEND.map((l) => (
          <li key={l.label} className="inline-flex items-center gap-[5px] whitespace-nowrap">
            <span aria-hidden className={l.swatch} />
            {l.label}
          </li>
        ))}
        {weather && Object.keys(weather).length > 0 && (
          <li className="whitespace-nowrap text-cal-ink-3 lg:ml-auto">{WEATHER_CREDIT}</li>
        )}
      </ul>
      {emailOpen && (
        <EmailOverviewDialog
          tripKey={trip.key}
          defaultTo={recipientEmails}
          defaultIntro={makeDefaultIntro(firstNames)}
          onClose={() => setEmailOpen(false)}
        />
      )}
      {peopleOpen && (
        <PeopleDialog
          tripKey={trip.key}
          travellers={trip.travellers}
          copied={trip.copied}
          clientIds={trip.clients.map((c) => c.id)}
          onClose={() => setPeopleOpen(false)}
        />
      )}
    </div>
  );
}
