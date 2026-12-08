"use client";

import { useEffect, useId, useState } from "react";
import { formatClock } from "@/lib/trips/format";
import { PROGRAMME_LIMITS, type ProgrammePart } from "@/lib/trips/programme";
import type { PlanItem } from "@/lib/trips/types";

/** A row as typed: the time on the clock, not yet minutes after the visit starts. */
export type DraftRow = { key: number; time: string; label: string; person: string; withPerson: boolean };

let nextKey = 0;
const newKey = () => ++nextKey;

function toMin(value: string): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

/** The visit's programme as rows to edit. */
export function draftRows(item: PlanItem): DraftRow[] {
  if (item.startMin == null) return [];
  return (item.programme ?? []).map((p) => ({
    key: newKey(),
    time: formatClock(item.startMin! + p.at),
    label: p.label,
    person: p.person ?? "",
    withPerson: !!p.person,
  }));
}

/** Rows follow the visit when its start moves. */
export function shiftDraft(rows: DraftRow[], delta: number): DraftRow[] {
  if (!delta) return rows;
  return rows.map((r) => {
    const min = toMin(r.time);
    return min === undefined ? r : { ...r, time: formatClock(Math.max(0, Math.min(1439, min + delta))) };
  });
}

/** The rows as saved, minutes after `startMin`; blank rows go. An error when a time is missing or outside the visit. */
export function draftToParts(rows: DraftRow[], startMin: number, endMin: number): { parts: ProgrammePart[] } | { error: string } {
  const parts: ProgrammePart[] = [];
  for (const r of rows) {
    const label = r.label.trim();
    if (!label) continue;
    const min = toMin(r.time);
    if (min === undefined) return { error: `Give "${label}" a time.` };
    if (min < startMin || min >= endMin) return { error: `Programme times must fall within the visit (${formatClock(startMin)}–${formatClock(endMin)}).` };
    parts.push({ at: min - startMin, label, person: r.withPerson ? r.person.trim() || null : null });
  }
  return { parts: parts.sort((a, b) => a.at - b.at) };
}

/** Whether the rows say something other than what is saved. */
export function draftChanged(rows: DraftRow[], item: PlanItem): boolean {
  const saved = draftRows(item).map((r) => [r.time, r.label, r.person]);
  const now = rows.filter((r) => r.label.trim()).map((r) => [r.time, r.label.trim(), r.withPerson ? r.person.trim() : ""]);
  return JSON.stringify(saved) !== JSON.stringify(now);
}

type Contact = { name: string; role: string | null };

const input = "rounded-md border border-cal-field-line bg-cal-card px-2 py-1.5 text-base text-cal-ink sm:text-xs [@media(hover:none)]:min-h-11";

// Suggested times inside a visit (Daniel, 2026-12-08): time and label, a person if wanted. Everyone on the trip
// sees them. Saved with the panel's Save changes.
export default function ProgrammeEditor({ rows, onChange, companyId, visitStart, visitEnd }: {
  rows: DraftRow[];
  onChange: (rows: DraftRow[]) => void;
  companyId: string | null;
  /** The visit's start and end as typed in the panel, "09:00". */
  visitStart: string;
  visitEnd: string;
}) {
  const listId = useId();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const wantsContacts = !!companyId && rows.some((r) => r.withPerson);
  useEffect(() => {
    if (!wantsContacts || contacts.length) return;
    let live = true;
    fetch(`/api/company-contacts?companyId=${companyId}`)
      .then((r) => r.json())
      .then((d: { groups?: { contacts?: Contact[] }[] }) => {
        if (live) setContacts((d.groups ?? []).flatMap((g) => g.contacts ?? []));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [wantsContacts, companyId, contacts.length]);

  const set = (key: number, patch: Partial<DraftRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  function add() {
    const last = rows.length ? toMin(rows[rows.length - 1].time) : undefined;
    const start = toMin(visitStart) ?? 540;
    const time = last !== undefined ? formatClock(Math.min(1439, last + 60)) : formatClock(start);
    onChange([...rows, { key: newKey(), time, label: "", person: "", withPerson: false }]);
  }

  return (
    <section aria-label="Programme" className="mt-4 border-t border-cal-line pt-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-cal-ink-2 sm:text-[11px]">Programme</h3>
        <span className="text-sm text-cal-ink-3 sm:text-[11px]">Suggested times · everyone on the trip sees them</span>
      </div>
      <ul className="mt-2 flex flex-col gap-2">
        {rows.map((r, i) => (
          <li key={r.key} className="rounded-lg border border-cal-line bg-cal-panel p-2">
            <div className="flex gap-2">
              <input
                type="time"
                aria-label={`Part ${i + 1} time`}
                value={r.time}
                onChange={(e) => set(r.key, { time: e.target.value })}
                className={`w-28 flex-none ${input}`}
              />
              <input
                aria-label={`Part ${i + 1}`}
                value={r.label}
                maxLength={PROGRAMME_LIMITS.label}
                onChange={(e) => set(r.key, { label: e.target.value })}
                placeholder="e.g. Quality department"
                className={`min-w-0 flex-1 ${input}`}
              />
              <button
                type="button"
                aria-label={`Remove part ${i + 1}`}
                onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
                className="flex-none px-1 text-base text-cal-ink-3 [@media(hover:none)]:min-h-11 [@media(hover:none)]:min-w-11"
              >
                ×
              </button>
            </div>
            <div className="mt-1.5 pl-[7.5rem]">
              {r.withPerson ? (
                <input
                  aria-label={`Part ${i + 1} with`}
                  value={r.person}
                  maxLength={PROGRAMME_LIMITS.person}
                  list={contacts.length ? listId : undefined}
                  onChange={(e) => set(r.key, { person: e.target.value })}
                  onBlur={() => !r.person.trim() && set(r.key, { withPerson: false, person: "" })}
                  placeholder="With… (a contact, or type a name)"
                  autoFocus={!r.person}
                  className={`w-full ${input}`}
                />
              ) : (
                <button type="button" aria-label={`Add a person to part ${i + 1}`} onClick={() => set(r.key, { withPerson: true })} className="text-sm text-accent sm:text-xs [@media(hover:none)]:min-h-11">
                  + Add a person
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {contacts.length > 0 && (
        <datalist id={listId}>
          {contacts.map((c) => (
            <option key={`${c.name}-${c.role}`} value={c.role ? `${c.name} · ${c.role}` : c.name} />
          ))}
        </datalist>
      )}
      {rows.length < PROGRAMME_LIMITS.rows && (
        <button
          type="button"
          onClick={add}
          className="mt-2 w-full rounded-lg border border-dashed border-cal-field-line py-1.5 text-sm text-cal-ink-2 sm:text-xs [@media(hover:none)]:min-h-11"
        >
          + Add to the programme
        </button>
      )}
      {rows.length > 0 && (
        <p className="mt-1.5 text-sm text-cal-ink-3 sm:text-[11px]">Each part runs until the next one starts; the last until the visit ends ({visitEnd}).</p>
      )}
    </section>
  );
}
