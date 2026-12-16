"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setVisitLocationAction } from "@/app/trips/[key]/actions";
import { savePlan } from "@/lib/plan-edits/outbox";
import VisitNotes from "@/components/notes/VisitNotes";
import type { VisitNote } from "@/lib/notes/types";
import { formatClock, formatShortWhen, formatWhen } from "@/lib/trips/format";
import AddressDialog from "./AddressDialog";
import NewCompanyDialog from "./NewCompanyDialog";
import ProgrammeEditor, { draftChanged, draftRows, draftToParts, shiftDraft, type DraftRow } from "./ProgrammeEditor";
import SelectionPanel from "./SelectionPanel";
import SupplierCard from "./SupplierCard";
import VisitHostPicker from "./VisitHostPicker";
import type { PlanItem, VisitStatus } from "@/lib/trips/types";

const OPTIONS: { value: VisitStatus; label: string }[] = [
  { value: "proposed", label: "Proposed" },
  { value: "confirmed", label: "Confirmed" },
  { value: "declined", label: "Declined" },
];

// All day: 09:00 to 18:00 (Daniel, 2026-12-08), and the times can still be changed by hand.
const WORKDAY = { start: 9 * 60, end: 18 * 60 };
const toClock = (min: number | null) => (min == null ? "" : formatClock(min));
function toMin(value: string): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}
// Same field look as BlockEditDialog.
const field = "mt-0.5 w-full rounded-md border border-cal-field-line bg-cal-card px-2 py-1.5 text-base text-cal-ink sm:text-xs [@media(hover:none)]:min-h-11";
const label = "block text-sm text-cal-ink-3 sm:text-[11px]";

/** The notes GET /api/visit-notes gave for one visit, or that it failed. */
type LoadedNotes = { itemId: string; notes: VisitNote[]; canWrite: boolean; draftOwner: string | null } | { itemId: string; failed: true };

/** The site picker's last option: make a new site. */
const NEW_SITE = "__new-site";

// Closes only through its Close button: the photo viewer is portaled to <body>, so an outside-click
// close would shut the popover whenever a photo is tapped.
export default function VisitPopover({ item, tripKey, timeZone, onClose }: {
  item: PlanItem;
  tripKey: string;
  /** The trip's clock (tripTimeZone), for note times. */
  timeZone?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<VisitStatus>(item.status ?? "proposed");
  const [note, setNote] = useState(item.statusNote ?? "");
  const [sites, setSites] = useState<{ id: string; name: string; city: string | null }[]>([]);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [addressOpen, setAddressOpen] = useState(false);
  const [siteOpen, setSiteOpen] = useState(false);

  function pickSite(value: string) {
    if (value === NEW_SITE) return setSiteOpen(true);
    if (!value) return;
    start(async () => {
      const result = await setVisitLocationAction(item.id, value);
      if (!result.ok) return setError(result.error);
      router.refresh();
    });
  }

  // Times are the visit's wall-clock minutes, the same clock as the grid. Only visits with both times are editable here.
  const hasTimes = item.kind === "visit" && item.startMin != null && item.endMin != null;
  const [starts, setStarts] = useState(toClock(item.startMin));
  const [ends, setEnds] = useState(toClock(item.endMin));
  // Until Ends is changed by hand, it follows Starts and the visit keeps its length.
  const [endsByHand, setEndsByHand] = useState(false);
  const length = item.startMin != null && item.endMin != null ? item.endMin - item.startMin : null;
  // What All day replaced, to put back when it is unticked.
  const [beforeAllDay, setBeforeAllDay] = useState<{ starts: string; ends: string } | null>(null);
  // Ticked for a visit that is 09:00 to 18:00, and stays ticked while its hours are fine-tuned.
  const [allDay, setAllDay] = useState(toClock(item.startMin) === formatClock(WORKDAY.start) && toClock(item.endMin) === formatClock(WORKDAY.end));

  // The programme as typed, on the clock. It moves with Starts.
  const [programme, setProgramme] = useState<DraftRow[]>(() => draftRows(item));
  function moveStart(from: string, to: string) {
    const a = toMin(from);
    const b = toMin(to);
    if (a !== undefined && b !== undefined) setProgramme((rows) => shiftDraft(rows, b - a));
  }

  function changeStarts(value: string) {
    moveStart(starts, value);
    setStarts(value);
    const min = toMin(value);
    if (!endsByHand && min !== undefined && length != null) setEnds(formatClock(Math.min(1439, min + length)));
  }
  function toggleAllDay(on: boolean) {
    setAllDay(on);
    if (on) {
      setBeforeAllDay({ starts, ends });
      moveStart(starts, formatClock(WORKDAY.start));
      setStarts(formatClock(WORKDAY.start));
      setEnds(formatClock(WORKDAY.end));
    } else if (beforeAllDay) {
      moveStart(starts, beforeAllDay.starts);
      setStarts(beforeAllDay.starts);
      setEnds(beforeAllDay.ends);
      setBeforeAllDay(null);
    }
  }
  const timesChanged = hasTimes && (toMin(starts) !== item.startMin || toMin(ends) !== item.endMin);
  const programmeChanged = hasTimes && draftChanged(programme, item);
  async function saveAll() {
    // Checked before anything is saved, so a bad programme time saves nothing.
    let parts = null;
    if (programmeChanged && programme.length) {
      const startMin = toMin(starts);
      const endMin = toMin(ends);
      if (startMin === undefined || endMin === undefined) return setError("Fill in both times.");
      const checked = draftToParts(programme, startMin, endMin);
      if ("error" in checked) return setError(checked.error);
      parts = checked.parts;
    }
    if (timesChanged) {
      const startMin = toMin(starts);
      const endMin = toMin(ends);
      if (startMin === undefined || endMin === undefined) return setError("Fill in both times.");
      const timed = await savePlan(tripKey, "setVisitTimes", [item.id, startMin, endMin], `Times of ${item.title}`);
      if (!timed.ok) return setError(timed.error);
      // The times are saved; show them even if the status save below fails.
      if (!timed.queued) router.refresh();
    }
    if (programmeChanged) {
      const saved = await savePlan(tripKey, "setVisitProgramme", [item.id, parts ?? []], `Programme of ${item.title}`);
      if (!saved.ok) return setError(saved.error);
      if (!saved.queued) router.refresh();
    }
    const result = await savePlan(tripKey, "setVisitStatus", [item.id, status, note], `${item.title}: ${status}`);
    if (!result.ok) return setError(result.error);
    if (!result.queued) router.refresh();
    onClose();
  }

  useEffect(() => {
    if (!item.companyId) return;
    fetch(`/api/company-locations?companyId=${item.companyId}`)
      .then((r) => r.json())
      .then((d) => setSites(d.locations ?? []));
  }, [item.companyId]);

  // Notes exist only on company visits. A failed load leaves the rest of the popover working.
  const companyVisit = item.kind === "visit" && !!item.companyId;
  const [loaded, setLoaded] = useState<LoadedNotes | null>(null);
  // Try again after a failed load: each try fetches anew.
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!companyVisit) return;
    const itemId = item.id;
    let live = true;
    (async () => {
      try {
        const res = await fetch(`/api/visit-notes?itemId=${encodeURIComponent(itemId)}`, { cache: "no-store" });
        const body = res.ok ? ((await res.json()) as { notes?: unknown; canWrite?: unknown; draftOwner?: unknown }) : null;
        if (!live) return;
        setLoaded(
          body && Array.isArray(body.notes)
            ? {
                itemId,
                notes: body.notes as VisitNote[],
                canWrite: body.canWrite === true,
                draftOwner: typeof body.draftOwner === "string" ? body.draftOwner : null,
              }
            : { itemId, failed: true },
        );
      } catch {
        if (live) setLoaded({ itemId, failed: true });
      }
    })();
    return () => {
      live = false;
    };
  }, [item.id, companyVisit, tries]);
  // What was loaded for another visit doesn't count: this one is still loading.
  const notes = loaded?.itemId === item.id ? loaded : null;

  return (
    <SelectionPanel
      label={`Visit ${item.title}`}
      onClose={onClose}
      actions={
        <>
          {error && <p className="mb-2 text-sm text-cal-error-ink sm:text-xs">{error}</p>}
          <button
            disabled={pending}
            onClick={() => start(saveAll)}
            className="w-full rounded-md bg-brand py-1.5 text-sm font-semibold text-white disabled:opacity-60 sm:text-xs [@media(hover:none)]:min-h-11"
          >
            {/* Saves status, note, times and programme. Not just "Save": a note's screen has its own. */}
            {pending ? "Saving…" : "Save changes"}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0">
          {/* The dialog's heading; the Notes section's heading sits under it. */}
          <h2 className="text-lg font-semibold leading-snug sm:text-sm">{item.title}</h2>
          {item.day && <p className="text-sm font-medium text-cal-ink-2 sm:text-xs">{formatWhen(item.day, item.startMin, item.endMin)}</p>}
          {item.place?.town && <p className="text-sm text-cal-ink-3 sm:text-xs">{item.place.town}{item.locationPrecision === "city" && " (town centre, no exact address)"}</p>}
          {item.kind === "visit" && item.companyId && (
            <button type="button" onClick={() => setAddressOpen(true)} className="text-sm text-accent hover:underline sm:text-xs [@media(hover:none)]:-my-2 [@media(hover:none)]:py-2">
              {item.locationPrecision === "address" ? "Edit address" : "Add address"}
            </button>
          )}
        </div>
        <button onClick={onClose} className="ml-auto flex-none text-sm text-cal-ink-3 sm:text-xs [@media(hover:none)]:min-h-11">Close</button>
      </div>
      {hasTimes && (
        <div className="mt-3">
          <div className="flex items-end gap-2">
            <label className={`min-w-0 flex-1 ${label}`}>Starts
              <input type="time" value={starts} onChange={(e) => changeStarts(e.target.value)} className={field} />
            </label>
            <label className={`min-w-0 flex-1 ${label}`}>Ends
              <input
                type="time"
                value={ends}
                onChange={(e) => {
                  setEndsByHand(true);
                  setEnds(e.target.value);
                }}
                className={field}
              />
            </label>
            <label className="flex flex-none items-center gap-2 whitespace-nowrap pb-2 text-sm text-cal-ink-2 sm:pb-1.5 sm:text-xs [@media(hover:none)]:min-h-11 [@media(hover:none)]:pb-0">
              <input type="checkbox" checked={allDay} onChange={(e) => toggleAllDay(e.target.checked)} className="size-4" />
              All day
            </label>
          </div>
        </div>
      )}
      {item.companyId && (
        // The supplier's host and bags, in the panel with the schedule (one view, Daniel 2026-12-09).
        <div className="mt-3">
          <SupplierCard companyId={item.companyId} tripKey={tripKey} inPanel figures={!item.ours} host={item.hostName ? { name: item.hostName, role: item.hostRole } : null} hostPicker={<VisitHostPicker key={item.id} item={item} />} />
        </div>
      )}
      {addressOpen && item.companyId && (
        <AddressDialog itemId={item.id} companyId={item.companyId} visitName={item.title} onClose={() => setAddressOpen(false)} />
      )}
      {/* Our own office is always confirmed: nothing to propose, confirm or note. */}
      {!item.ours && (
        <>
          <div className="mt-3 flex gap-1" role="radiogroup" aria-label="Supplier status">
            {OPTIONS.map((o) => (
              <button
                key={o.value}
                role="radio"
                aria-checked={status === o.value}
                onClick={() => setStatus(o.value)}
                className={`flex-1 rounded-md border px-2 py-1 text-sm sm:text-xs [@media(hover:none)]:min-h-11 ${status === o.value ? "border-brand bg-brand text-white" : "border-cal-field-line"}`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note, e.g. confirmed by João on WhatsApp"
            className="mt-2 w-full rounded-md border border-cal-field-line px-2 py-1.5 text-base sm:text-xs [@media(hover:none)]:min-h-11"
          />
        </>
      )}
      {item.kind === "visit" && item.companyId && (
        // Another of the company's sites (a farm, a mill), or a new one made here and saved to sys.
        <select
          className="mt-2 w-full rounded-md border border-cal-field-line px-2 py-1.5 text-base sm:text-xs [@media(hover:none)]:min-h-11"
          value=""
          onChange={(e) => pickSite(e.target.value)}
        >
          <option value="">Visit another site…</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>{s.name}{s.city ? ` · ${s.city}` : ""}</option>
          ))}
          <option value={NEW_SITE}>+ New site…</option>
        </select>
      )}
      {hasTimes && (
        <ProgrammeEditor rows={programme} onChange={setProgramme} companyId={item.companyId} visitStart={starts} visitEnd={ends} />
      )}
      {siteOpen && item.companyId && <NewCompanyDialog kind="site" itemId={item.id} companyName={item.title} onClose={() => setSiteOpen(false)} />}
      {companyVisit && (
        <div className="mt-4 border-t border-cal-line pt-3">
          {notes === null ? (
            <p role="status" className="text-xs text-cal-faint">Loading notes…</p>
          ) : "failed" in notes ? (
            <div className="flex flex-wrap items-center gap-x-2">
              <p role="status" className="text-xs text-cal-faint">Couldn&apos;t load notes.</p>
              <button
                type="button"
                onClick={() => {
                  setLoaded(null);
                  setTries((n) => n + 1);
                }}
                className="rounded-md border border-cal-field-line px-2 py-1 text-xs font-medium text-cal-ink-2 [@media(hover:none)]:min-h-11"
              >
                Try again
              </button>
            </div>
          ) : (
            <VisitNotes
              key={item.id}
              itemId={item.id}
              tripKey={tripKey}
              initial={notes.notes}
              canWrite={notes.canWrite}
              surface="calendar"
              timeZone={timeZone}
              draftOwner={notes.draftOwner}
              // The calendar is staff-only (DndCalendar), so the crop estimate box is offered.
              crop={{ visitDay: item.day, companyName: item.title }}
              visit={{ title: item.title, when: item.day ? formatShortWhen(item.day, item.startMin, item.endMin) : "" }}
            />
          )}
        </div>
      )}
    </SelectionPanel>
  );
}
