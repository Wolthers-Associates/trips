"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { setVisitHostAction } from "@/app/trips/[key]/actions";
import type { PlanItem } from "@/lib/trips/types";
import HostPicker from "./HostPicker";

// The host picker for one visit: picking saves at once. On failure it goes back to the saved host and says why.
export default function VisitHostPicker({ item }: { item: PlanItem }) {
  const router = useRouter();
  const initial = item.hostContactId ?? "";
  const [value, setValue] = useState(initial);
  const saved = useRef(initial);
  const seen = useRef(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A new host from outside (after router.refresh) shows up, unless a save is running.
  if (initial !== seen.current && !pending) {
    seen.current = initial;
    saved.current = initial;
    if (value !== initial) setValue(initial);
  }

  if (!item.companyId) return null;

  async function onChange(id: string) {
    if (id === saved.current) return;
    setValue(id);
    setPending(true);
    setError(null);
    try {
      const result = await setVisitHostAction(item.id, id || null);
      if (result.ok) {
        saved.current = id;
        router.refresh();
      } else {
        setValue(saved.current);
        setError(result.error);
      }
    } catch {
      setValue(saved.current);
      setError("Couldn't reach the server. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <HostPicker itemId={item.id} companyId={item.companyId} value={value} onChange={onChange} disabled={pending} />
      {pending && <p className="mt-1 text-xs text-cal-ink-3">Saving…</p>}
      {error && <p className="mt-1 text-xs text-cal-error-ink">{error}</p>}
    </div>
  );
}
