"use client";

import { useEffect, useState } from "react";
import { companyDisplayName, companyPlace } from "@/lib/companies/display";
import type { CompanyHit } from "@/lib/companies/search";
import type { CompanyGroup } from "@/lib/companies/same-company";

const btn = "flex w-full items-start justify-between gap-2 px-2 py-1.5 text-left hover:bg-cal-chip disabled:opacity-60 [@media(hover:none)]:min-h-11";

function tip(h: CompanyHit): string {
  const display = companyDisplayName(h.name, h.fantasyName);
  const legal = display !== h.name ? h.name : null;
  const place = companyPlace(h.city, h.state);
  return [display, legal, h.address?.trim(), [place, h.country?.trim()].filter(Boolean).join(", ")].filter(Boolean).join("\n");
}

// One row per company; a company with several offices opens inline to list them.
export default function CompanyGroupList({
  groups,
  onPick,
  disabled,
  listedIds = [],
}: {
  groups: CompanyGroup[];
  onPick: (hit: CompanyHit) => void;
  disabled?: boolean;
  listedIds?: string[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setOpen(null), [groups]);
  const listed = (id: string) => listedIds.includes(id);
  const mark = <span className="shrink-0 text-[11px] text-accent">in the list ↑</span>;

  return (
    <ul>
      {groups.map((g) => {
        if (g.offices.length === 1) {
          const h = g.offices[0];
          const display = companyDisplayName(h.name, h.fantasyName);
          const sub = [companyPlace(h.city, h.state), display !== h.name ? h.name : null].filter(Boolean).join(" · ");
          return (
            <li key={g.key}>
              <button type="button" title={tip(h)} disabled={disabled} onClick={() => onPick(h)} className={btn}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold">{display}</span>
                  {sub && <span className="block truncate text-[11px] text-cal-ink-3">{sub}</span>}
                </span>
                {listed(h.id) && mark}
              </button>
            </li>
          );
        }
        const expanded = open === g.key;
        return (
          <li key={g.key}>
            <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : g.key)} className={btn}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold">{g.label}</span>
                <span className="block truncate text-[11px] text-cal-ink-3">{g.offices.length} locations</span>
              </span>
              <span aria-hidden className="shrink-0 text-[11px] text-cal-ink-3">{expanded ? "▴" : "▾"}</span>
            </button>
            {expanded && (
              <ul className="border-t border-cal-line pl-3">
                {g.offices.map((h) => {
                  const display = companyDisplayName(h.name, h.fantasyName);
                  const address = h.address?.trim();
                  const place = companyPlace(h.city, h.state);
                  // An office sys has no address or town for would otherwise be an empty row.
                  const unplaced = !address && !place;
                  const where = place ?? h.country?.trim();
                  return (
                    <li key={h.id}>
                      <button type="button" title={tip(h)} disabled={disabled} onClick={() => onPick(h)} className={btn}>
                        <span className="min-w-0 flex-1">
                          {display !== g.label && <span className="block truncate text-xs font-semibold">{display}</span>}
                          {address && <span className="block truncate text-xs">{address}</span>}
                          {where && <span className="block truncate text-[11px] text-cal-ink-3">{where}</span>}
                          {unplaced && <span className="block truncate text-[11px] italic text-cal-ink-3">No address or town in sys</span>}
                        </span>
                        {listed(h.id) && mark}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
