"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import type { TripCard } from "@/lib/trips/dashboard-model";
import { dateRangeParts, formatKm, formatStayDays } from "@/lib/trips/format";
import type { Audience } from "@/components/shell/menu";
import { Avatars, plural, StageChip, tripHref, VisitPips } from "./bits";

// Copies the key without opening the trip: it sits above the card's stretched link.
function KeyChip({ tripKey }: { tripKey: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${tripKey}`}
      title="Copy key"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        navigator.clipboard?.writeText(tripKey).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }, () => undefined);
      }}
      className="relative z-10 inline-flex items-center gap-[5px] whitespace-nowrap rounded-md border border-white/20 bg-white/15 px-[7px] py-[3px] font-figures text-[11.5px] hover:bg-white/25"
    >
      {copied ? "Copied" : tripKey}
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15V5a2 2 0 0 1 2-2h10" />
      </svg>
    </button>
  );
}

const stripText = "absolute inset-y-0 left-0 flex items-center justify-center text-[10.5px] font-semibold uppercase tracking-[0.09em]";

// The wording sits across the fill's edge: dark on the bare strip, and a white
// copy clipped to the fill, so every letter stays readable in both themes.
function Strip({ when }: { when: TripCard["when"] }) {
  const text = when.phase === "ongoing" ? `${when.label} · on the road` : when.label;
  const fill = Math.round(when.fill * 100);
  return (
    <div className="pointer-events-none relative h-[22px] bg-strip">
      <b className={`${stripText} right-0 text-strip-ink`}>{text}</b>
      {fill > 0 && (
        <span aria-hidden="true" className="absolute inset-y-0 left-0 overflow-hidden bg-strip-fill" style={{ width: `${fill}%` }}>
          <b className={`${stripText} text-white`} style={{ width: `${10000 / fill}%` }}>
            {text}
          </b>
        </span>
      )}
    </div>
  );
}

function Route({ card, audience }: { card: TripCard; audience: Audience }) {
  if (!card.planned) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-[10px] border border-dashed border-line-strong px-3 py-2.5 text-[12.5px] text-ink-2">
        <span>Route not planned yet</span>
        {audience === "staff" && (
          <Link href={tripHref(card.key, audience)} className="relative z-10 whitespace-nowrap font-semibold text-accent">
            Plan route →
          </Link>
        )}
      </div>
    );
  }
  if (card.route.length === 0) return <p className="m-0 text-[13px] text-ink-3">No overnight stops</p>;
  return (
    <ul className="m-0 grid list-none gap-1 p-0">
      {card.route.map((stop) => (
        <li key={stop.town} className="grid grid-cols-[14px_1fr_auto] items-center gap-2 text-[13px] text-ink-2">
          <span className="h-2 w-2 justify-self-center rounded-full border-2 border-dot bg-card" />
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span className="min-w-0 text-ink">{stop.town}</span>
            <span className="whitespace-nowrap font-figures text-[11px] text-ink-3">{formatStayDays(stop.days)}</span>
          </span>
          <span className="text-xs text-ink-3">{plural(stop.nights, "night")}</span>
        </li>
      ))}
    </ul>
  );
}

/** One trip, laid out like the old app's card: header, time strip, dates, client, route, people, footer. */
export default function TripCardView({ card, past = false, audience = "staff" }: { card: TripCard; past?: boolean; audience?: Audience }) {
  return (
    <article
      className={`relative flex h-full flex-col overflow-hidden rounded-[14px] border border-line bg-card shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-card-hover max-[600px]:rounded-none max-[600px]:border-x-0 max-[600px]:shadow-none max-[600px]:hover:translate-y-0 max-[600px]:hover:shadow-none ${
        past ? "opacity-70 grayscale hover:opacity-100 hover:grayscale-0" : ""
      }`}
    >
      <div className="flex items-start gap-2.5 bg-head px-4 pb-3 pt-3.5 text-white">
        <h3 className="m-0 flex-1 text-[15.5px] font-semibold leading-tight tracking-[-0.01em]">
          <Link href={tripHref(card.key, audience)} className="after:absolute after:inset-0 after:content-['']">
            {card.title}
          </Link>
        </h3>
        <KeyChip tripKey={card.key} />
      </div>
      <Strip when={card.when} />

      <div className="grid flex-1 content-start gap-3 px-4 pb-4 pt-3.5 max-[600px]:pt-3">
        <div className="flex items-center justify-between gap-2 text-[13px] text-ink-2">
          <span className="font-figures font-medium text-ink tabular-nums">
            {dateRangeParts(card.startDate, card.endDate).map((part, i) => (
              <Fragment key={i}>
                {i > 0 && " – "}
                <span className="text-[11px] font-normal text-ink-3">{part.weekday}</span> {part.date}
              </Fragment>
            ))}
          </span>
          <span>{plural(card.dayCount, "day")}</span>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm font-semibold text-ink">
          <span className="min-w-0">{card.client}</span>
          <StageChip stage={card.stage} />
        </div>
        <div>
          <div className="mb-1.5 flex justify-between text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-3">
            <span>Route</span>
            {card.driveM > 0 && <span className="font-figures tracking-normal">{formatKm(card.driveM)}</span>}
          </div>
          <Route card={card} audience={audience} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <Avatars staff={card.staff} />
          <span className="text-right text-[12.5px] text-ink-3">{card.guests.label}</span>
        </div>
      </div>

      <div className="flex items-center gap-3.5 border-t border-line px-4 py-2.5 text-[12.5px] text-ink-3 max-[600px]:gap-2.5 max-[600px]:py-[11px]">
        <span className="inline-flex items-center gap-1.5 text-ink-2">
          {!past && card.visits.total > 0 && <VisitPips visits={card.visits} />}
          {card.visits.label}
        </span>
        <span className="flex-1" />
        <span>💬 {card.comments}</span>
        <span className="font-semibold text-accent">Open →</span>
      </div>
    </article>
  );
}
