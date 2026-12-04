"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sortCards, type SortColumn, type TripCard } from "@/lib/trips/dashboard-model";
import type { Audience } from "@/components/shell/menu";
import { Avatars, StageChip, tripHref, VisitPips } from "./bits";
import styles from "./TripTable.module.css";

const COLUMNS: { id: SortColumn; label: string; aria?: string }[] = [
  { id: "key", label: "Key" },
  { id: "trip", label: "Trip" },
  { id: "dates", label: "Dates" },
  { id: "when", label: "When" },
  { id: "route", label: "Route" },
  { id: "visits", label: "Visits" },
  { id: "team", label: "Team" },
  { id: "stage", label: "Stage" },
  { id: "comments", label: "💬", aria: "Comments" },
];

type Sort = { column: SortColumn; dir: "asc" | "desc"; touched: boolean };

const td = "border-b border-line px-3.5 py-3 align-middle text-[13px]";

function Row({ card, past, audience, onOpen }: { card: TripCard; past: boolean; audience: Audience; onOpen: () => void }) {
  const href = tripHref(card.key, audience);
  return (
    <tr
      className={`${styles.row} group cursor-pointer transition-colors hover:bg-brand-tint ${past ? "text-ink-3" : "text-ink-2"}`}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a, button")) return; // The title link navigates on its own.
        onOpen();
      }}
    >
      <td className={td}>
        <span className="whitespace-nowrap rounded-md border border-line bg-page px-[7px] py-[3px] font-figures text-xs text-ink">{card.key}</span>
      </td>
      <td className={`${td} min-[701px]:min-w-[220px]`}>
        <Link href={href} className={past ? "font-medium text-ink-2" : "font-semibold text-ink"}>
          {card.title}
        </Link>
        <div className="mt-0.5 text-xs text-ink-3">{[card.client, card.guests.label].filter(Boolean).join(" · ")}</div>
      </td>
      <td className={`${td} whitespace-nowrap font-figures`}>{card.shortDates}</td>
      <td className={td}>
        {past ? (
          <span className="text-xs">{card.when.label}</span>
        ) : (
          <div className="flex min-w-[130px] items-center gap-2 max-[700px]:min-w-0">
            <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-strip max-[700px]:w-14 max-[700px]:flex-none">
              <i className="block h-full bg-strip-fill" style={{ width: `${Math.round(card.when.fill * 100)}%` }} />
            </div>
            <span className="whitespace-nowrap text-xs text-ink-2">{card.when.label}</span>
          </div>
        )}
      </td>
      <td className={`${td} max-w-[300px] leading-relaxed`}>
        {card.planned ? (
          card.route.map((s) => s.town).join(" · ") || <span className="text-ink-3">No overnight stops</span>
        ) : (
          <span className="italic text-ink-3">Route not planned yet</span>
        )}
      </td>
      <td className={td}>
        {card.visits.total === 0 ? (
          <span className="text-ink-3" title="No visits yet">—</span>
        ) : past ? (
          <span className="whitespace-nowrap font-figures">{card.visits.label}</span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <VisitPips visits={card.visits} />
            <span className="font-figures">
              {card.visits.confirmed}/{card.visits.total}
            </span>
          </span>
        )}
      </td>
      <td className={td}>
        <Avatars staff={card.staff} />
      </td>
      <td className={td}>
        <StageChip stage={card.stage} />
      </td>
      <td className={`${td} font-figures`}>{card.comments}</td>
    </tr>
  );
}

/** The table view: upcoming trips first (the page heading names them), then a "Past" group. */
export default function TripTable({ current, past, audience = "staff" }: { current: TripCard[]; past: TripCard[]; audience?: Audience }) {
  const router = useRouter();
  const [sort, setSort] = useState<Sort>({ column: "dates", dir: "asc", touched: false });
  // Until a header is clicked, keep the page's order: dates ascending for current trips, the most recent past trip first.
  const order = (cards: TripCard[]) => (sort.touched ? sortCards(cards, sort.column, sort.dir) : cards);

  const clickHeader = (column: SortColumn) =>
    setSort((s) => ({ column, dir: s.column === column && s.dir === "asc" ? "desc" : "asc", touched: true }));

  return (
    <div className="overflow-hidden rounded-[14px] border border-line bg-card shadow-card max-[600px]:rounded-none max-[600px]:border-x-0 max-[600px]:shadow-none">
      <table className={`${styles.table} w-full border-collapse`}>
        <thead>
          <tr>
            {COLUMNS.map((c) => {
              const sorted = sort.column === c.id;
              return (
                <th
                  key={c.id}
                  aria-sort={sorted ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  className="whitespace-nowrap border-b border-line bg-page px-3.5 py-[11px] text-left text-[11.5px] font-semibold text-ink-3"
                >
                  <button type="button" aria-label={c.aria} onClick={() => clickHeader(c.id)} className="hover:text-ink">
                    {c.label}
                    {sorted && <span className="text-ink-2" aria-hidden>{sort.dir === "asc" ? " ↓" : " ↑"}</span>}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {order(current).map((card) => (
            <Row key={card.key} card={card} past={false} audience={audience} onOpen={() => router.push(tripHref(card.key, audience))} />
          ))}
          {past.length > 0 && (
            <tr className={styles.group}>
              <td colSpan={COLUMNS.length} className="border-b border-line bg-page px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">
                Past · {past.length}
              </td>
            </tr>
          )}
          {order(past).map((card) => (
            <Row key={card.key} card={card} past audience={audience} onOpen={() => router.push(tripHref(card.key, audience))} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
