"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setVisitHostAction, setVisitLocationAction, setVisitStatusAction } from "@/app/trips/[key]/actions";
import SupplierCard from "./SupplierCard";
import type { PlanItem, VisitStatus } from "@/lib/trips/types";

const OPTIONS: { value: VisitStatus; label: string }[] = [
  { value: "proposed", label: "Proposed" },
  { value: "confirmed", label: "Confirmed" },
  { value: "declined", label: "Declined" },
];

export default function VisitPopover({ item, tripKey, onClose }: { item: PlanItem; tripKey: string; onClose: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState<VisitStatus>(item.status ?? "proposed");
  const [note, setNote] = useState(item.statusNote ?? "");
  const [sites, setSites] = useState<{ id: string; name: string; city: string | null }[]>([]);
  const [contacts, setContacts] = useState<{ id: string; name: string; role: string | null }[]>([]);
  const [host, setHost] = useState(item.hostContactId ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item.companyId) return;
    fetch(`/api/company-locations?companyId=${item.companyId}`)
      .then((r) => r.json())
      .then((d) => setSites(d.locations ?? []));
  }, [item.companyId]);

  useEffect(() => {
    if (!item.companyId) return;
    fetch(`/api/company-contacts?companyId=${item.companyId}`)
      .then((r) => r.json())
      .then((d) => setContacts(d.contacts ?? []));
  }, [item.companyId]);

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
          <p className="font-semibold">{item.title}</p>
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
      {item.companyId && (
        <select
          aria-label="Hosted by"
          value={host}
          onChange={(e) => setHost(e.target.value)}
          className="mt-2 w-full rounded-md border border-cal-field-line px-2 py-1.5 text-xs"
        >
          <option value="">No host yet</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>{c.name}{c.role ? ` (${c.role})` : ""}</option>
          ))}
        </select>
      )}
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
        {pending ? "Saving…" : "Save"}
      </button>
    </div>
  );
}
