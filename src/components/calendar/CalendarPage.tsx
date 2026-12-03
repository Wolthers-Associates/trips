"use client";

import { useState } from "react";
import { makeDefaultIntro } from "@/lib/email/overview";
import type { SupplierSuggestion } from "@/lib/suppliers/suggest";
import type { TripView } from "@/lib/trips/types";
import CalendarHeader from "./CalendarHeader";
import DndCalendar from "./DndCalendar";
import StageControl from "./StageControl";
import EmailOverviewDialog from "./EmailOverviewDialog";
import WeekGrid from "./WeekGrid";

export default function CalendarPage({ trip, isStaff, suggestions = [] }: { trip: TripView; isStaff: boolean; suggestions?: SupplierSuggestion[] }) {
  const [emailOpen, setEmailOpen] = useState(false);
  const travellerEmails = trip.travellers.flatMap((t) => (t.email ? [t.email] : []));
  const firstNames = trip.travellers.map((t) => t.name.split(" ")[0]);

  return (
    <main className="min-h-screen bg-[#f6f7f5] p-3 text-[#1a1a1a] [color-scheme:light] md:p-6">
      <div className="overflow-hidden rounded-xl border border-[#e3e3e3] bg-white">
        <CalendarHeader
          trip={trip}
          actions={
            isStaff && (
              <button onClick={() => setEmailOpen(true)} className="rounded-lg bg-[#2D5A47] px-3 py-1.5 text-sm font-semibold text-white">
                Email overview
              </button>
            )
          }
        />
        {isStaff && <StageControl tripKey={trip.key} stage={trip.stage} />}
        {isStaff ? <DndCalendar trip={trip} suggestions={suggestions} /> : <WeekGrid trip={trip} />}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-[#666]">
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#e3eee8] align-[-1px]" />Visit, confirmed</span>
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm border border-dashed border-[#2D5A47] align-[-1px]" />Visit, awaiting supplier</span>
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#f1f1f1] align-[-1px]" />Drive</span>
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#fdf3e1] align-[-1px]" />Meal</span>
      </div>
      {emailOpen && (
        <EmailOverviewDialog
          tripKey={trip.key}
          defaultTo={travellerEmails}
          defaultIntro={makeDefaultIntro(firstNames)}
          onClose={() => setEmailOpen(false)}
        />
      )}
    </main>
  );
}
