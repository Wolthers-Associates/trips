"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setVisitLocationAction, setVisitStatusAction } from "@/app/trips/[key]/actions";
import { formatWhen } from "@/lib/trips/format";
import AddressDialog from "./AddressDialog";
import SelectionPanel from "./SelectionPanel";
import SupplierCard from "./SupplierCard";
import VisitHostPicker from "./VisitHostPicker";
import { useCanHover } from "./useCanHover";
import type { PlanItem, VisitStatus } from "@/lib/trips/types";

const OPTIONS: { value: VisitStatus; label: string }[] = [
  { value: "proposed", label: "Proposed" },
  { value: "confirmed", label: "Confirmed" },
  { value: "declined", label: "Declined" },
];

export default function VisitPopover({ item, tripKey, onClose }: { item: PlanItem; tripKey: string; onClose: () => void }) {
  const router = useRouter();
  const canHover = useCanHover();
  const [status, setStatus] = useState<VisitStatus>(item.status ?? "proposed");
  const [note, setNote] = useState(item.statusNote ?? "");
  const [sites, setSites] = useState<{ id: string; name: string; city: string | null }[]>([]);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [addressOpen, setAddressOpen] = useState(false);

  useEffect(() => {
    if (!item.companyId) return;
    fetch(`/api/company-locations?companyId=${item.companyId}`)
      .then((r) => r.json())
      .then((d) => setSites(d.locations ?? []));
  }, [item.companyId]);

  return (
    <SelectionPanel label={`Visit ${item.title}`} onClose={onClose}>
      <div className="flex items-start gap-3">
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-snug sm:text-sm">{item.title}</p>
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
      {item.companyId && (
        // No hover on touch screens: the supplier card shows here instead, under the heading that names the visit.
        <div className="mt-3 hidden [@media(hover:none)]:block">
          <SupplierCard companyId={item.companyId} tripKey={tripKey} inPanel host={item.hostName ? { name: item.hostName, role: item.hostRole } : null} hostPicker={canHover ? undefined : <VisitHostPicker item={item} />} />
        </div>
      )}
      {addressOpen && item.companyId && (
        <AddressDialog itemId={item.id} companyId={item.companyId} visitName={item.title} onClose={() => setAddressOpen(false)} />
      )}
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
      {sites.length > 1 && (
        <select
          className="mt-2 w-full rounded-md border border-cal-field-line px-2 py-1.5 text-base sm:text-xs [@media(hover:none)]:min-h-11"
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
      {error && <p className="mt-2 text-sm text-cal-error-ink sm:text-xs">{error}</p>}
      <button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await setVisitStatusAction(item.id, status, note);
            if (!result.ok) return setError(result.error);
            router.refresh();
            onClose();
          })
        }
        className="mt-3 w-full rounded-md bg-brand py-1.5 text-sm font-semibold text-white disabled:opacity-60 sm:text-xs [@media(hover:none)]:min-h-11"
      >
        {pending ? "Saving…" : "Save"}
      </button>
    </SelectionPanel>
  );
}
