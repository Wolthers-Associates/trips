"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setVisitHostAction, setVisitLocationAction, setVisitStatusAction } from "@/app/trips/[key]/actions";
import VisitNotes from "@/components/notes/VisitNotes";
import type { VisitNote } from "@/lib/notes/types";
import SupplierCard from "./SupplierCard";
import HostPicker from "./HostPicker";
import type { PlanItem, VisitStatus } from "@/lib/trips/types";

const OPTIONS: { value: VisitStatus; label: string }[] = [
  { value: "proposed", label: "Proposed" },
  { value: "confirmed", label: "Confirmed" },
  { value: "declined", label: "Declined" },
];

/** The notes GET /api/visit-notes gave for one visit, or that it failed. */
type LoadedNotes = { itemId: string; notes: VisitNote[]; canWrite: boolean; draftOwner: string | null } | { itemId: string; failed: true };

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
  const [host, setHost] = useState(item.hostContactId ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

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
    <div className="fixed bottom-4 right-4 z-40 max-h-[calc(100dvh-5rem)] w-80 overflow-y-auto rounded-xl border border-cal-border bg-cal-card p-4 text-sm shadow-xl lg:bottom-10" role="dialog" aria-label={`Visit ${item.title}`}>
      {item.companyId && (
        // No hover on touch screens: the supplier card shows here instead.
        <div className="mb-3 hidden [@media(hover:none)]:block">
          <SupplierCard companyId={item.companyId} tripKey={tripKey} host={item.hostName ? { name: item.hostName, role: item.hostRole } : null} />
        </div>
      )}
      <div className="flex items-start">
        <div>
          {/* The dialog's heading; the Notes section's heading sits under it. */}
          <h2 className="font-semibold">{item.title}</h2>
          {item.place?.town && <p className="text-xs text-cal-ink-3">{item.place.town}{item.locationPrecision === "city" && " (town centre, no exact address)"}</p>}
        </div>
        <button onClick={onClose} className="ml-auto text-xs text-cal-ink-3">Close</button>
      </div>
      <div className="mt-3 flex gap-1" role="radiogroup" aria-label="Supplier status">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            role="radio"
            aria-checked={status === o.value}
            onClick={() => setStatus(o.value)}
            className={`flex-1 rounded-md border px-2 py-1 text-xs ${status === o.value ? "border-brand bg-brand text-white" : "border-cal-field-line"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {item.companyId && <HostPicker itemId={item.id} companyId={item.companyId} value={host} onChange={setHost} />}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note, e.g. confirmed by João on WhatsApp"
        className="mt-2 w-full rounded-md border border-cal-field-line px-2 py-1.5 text-xs"
      />
      {sites.length > 1 && (
        <select
          className="mt-2 w-full rounded-md border border-cal-field-line px-2 py-1.5 text-xs"
          defaultValue=""
          onChange={(e) =>
            e.target.value &&
            start(async () => {
              const result = await setVisitLocationAction(item.id, e.target.value);
              if (!result.ok) return setError(result.error);
              router.refresh();
            })
          }
        >
          <option value="">Visit another site…</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>{s.name}{s.city ? ` · ${s.city}` : ""}</option>
          ))}
        </select>
      )}
      {error && <p className="mt-2 text-xs text-cal-error-ink">{error}</p>}
      <button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await setVisitStatusAction(item.id, status, note);
            if (!result.ok) return setError(result.error);
            if (host !== (item.hostContactId ?? "")) {
              const hosted = await setVisitHostAction(item.id, host || null);
              if (!hosted.ok) return setError(hosted.error);
            }
            router.refresh();
            onClose();
          })
        }
        className="mt-3 w-full rounded-md bg-brand py-1.5 text-xs font-semibold text-white disabled:opacity-60"
      >
        {/* Not just "Save": a note's composer below has its own. */}
        {pending ? "Saving…" : "Save status"}
      </button>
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
            />
          )}
        </div>
      )}
    </div>
  );
}
