"use client";

import Link from "next/link";
import { useState } from "react";
import { prefCookie, VIEW_COOKIE, type ViewPref } from "@/lib/prefs";
import { matchesSearch, type TripCard } from "@/lib/trips/dashboard-model";
import type { Audience } from "@/components/shell/menu";
import { plural } from "./bits";
import CardsView from "./CardsView";
import NewTripFab from "./NewTripFab";
import TripTable from "./TripTable";
import ViewSwitch from "./ViewSwitch";

/** The main page under the app bar: one heading line (search, view switch), then the trips. */
export default function Dashboard({
  current,
  past,
  initialView,
  audience = "staff",
}: {
  current: TripCard[];
  past: TripCard[];
  initialView: ViewPref;
  audience?: Audience;
}) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState(initialView);
  const shownCurrent = current.filter((c) => matchesSearch(c, query));
  const shownPast = past.filter((c) => matchesSearch(c, query));

  const changeView = (next: ViewPref) => {
    setView(next);
    document.cookie = prefCookie(VIEW_COOKIE, next);
  };

  return (
    <>
      <main className="mx-auto max-w-[1240px] px-8 pb-[60px] pt-[22px] max-[600px]:px-0 max-[600px]:pb-[100px] max-[600px]:pt-3">
        <div className="mb-3.5 flex items-center gap-2.5 max-[600px]:flex-wrap max-[600px]:gap-y-3 max-[600px]:px-4">
          <h2 className="m-0 text-base font-semibold tracking-[-0.01em]">Current &amp; upcoming</h2>
          <span className="text-[13px] text-ink-3">{plural(shownCurrent.length, "trip")}</span>
          <label className="ml-3.5 flex h-9 flex-[0_1_320px] items-center gap-2 rounded-[9px] border border-line bg-card px-3 text-ink-3 max-[600px]:order-first max-[600px]:m-0 max-[600px]:h-10 max-[600px]:basis-full">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="flex-none">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              aria-label="Search trips"
              placeholder="Search trips, clients, suppliers…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full min-w-0 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
            />
          </label>
          <ViewSwitch view={view} onChange={changeView} />
          {/* In Cards view the "+" bar does this job; on phones the floating "+". */}
          {view === "table" && audience === "staff" && (
            <Link
              href="/trips/new"
              className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-brand px-3.5 text-[13px] font-semibold text-white hover:bg-brand-deep max-[600px]:hidden"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
              New trip
            </Link>
          )}
        </div>
        {view === "table" ? (
          <TripTable current={shownCurrent} past={shownPast} audience={audience} />
        ) : (
          <CardsView current={shownCurrent} past={shownPast} searching={query.trim() !== ""} audience={audience} />
        )}
      </main>
      {audience === "staff" && <NewTripFab />}
    </>
  );
}
