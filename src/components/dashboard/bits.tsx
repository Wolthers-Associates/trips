import { STAGE_LABEL } from "@/components/calendar/CalendarHeader";
import type { Audience } from "@/components/shell/menu";
import type { TripCard } from "@/lib/trips/dashboard-model";
import type { TripStage } from "@/lib/trips/types";

const STAGE_CLASS: Record<TripStage, string> = {
  draft: "bg-draft text-draft-ink",
  sent: "bg-sent text-sent-ink",
  approved: "bg-approved text-approved-ink",
  confirmed: "bg-confirmed text-confirmed-ink",
};

// A label, not a button, so it keeps its rounded tint.
export function StageChip({ stage }: { stage: TripStage }) {
  return (
    <span
      className={`inline-flex items-center gap-[5px] whitespace-nowrap rounded-full px-2 py-[3px] text-[11.5px] font-medium before:h-1.5 before:w-1.5 before:rounded-full before:bg-current before:opacity-80 before:content-[''] ${STAGE_CLASS[stage]}`}
    >
      {STAGE_LABEL[stage]}
    </span>
  );
}

/** Beyond this many visits the squares outgrow a card's footer; the words carry the count alone. */
export const MAX_PIPS = 12;

/** One small square per visit: green confirmed, red declined, grey waiting. Nothing past MAX_PIPS visits. */
export function VisitPips({ visits }: { visits: TripCard["visits"] }) {
  if (visits.total > MAX_PIPS) return null;
  const waiting = visits.total - visits.confirmed - visits.declined;
  const pips = [
    ...Array<string>(visits.confirmed).fill("bg-ok"),
    ...Array<string>(visits.declined).fill("bg-no"),
    ...Array<string>(waiting).fill("bg-line-strong"),
  ];
  return (
    <span className="inline-flex gap-[3px]" aria-hidden data-testid="visit-pips">
      {pips.map((cls, i) => (
        <i key={i} className={`h-[7px] w-[7px] rounded-[2px] ${cls}`} />
      ))}
    </span>
  );
}

export function Avatars({ staff }: { staff: TripCard["staff"] }) {
  return (
    <span className="flex">
      {staff.map((s, i) => (
        <span
          key={`${s.name}-${i}`}
          title={s.name}
          className={`grid h-[26px] w-[26px] place-items-center rounded-full border-2 border-card bg-brand text-[10.5px] font-semibold text-white ${i ? "-ml-1.5" : ""}`}
        >
          {s.initials}
        </span>
      ))}
    </span>
  );
}

/** Where a card or row leads: a client opens the trip page, staff the calendar. */
export const tripHref = (key: string, audience: Audience) => (audience === "client" ? `/trips/${key}` : `/trips/${key}/calendar`);

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
