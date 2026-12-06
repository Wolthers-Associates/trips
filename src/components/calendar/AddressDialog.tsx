"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { saveVisitAddressAction } from "@/app/trips/[key]/actions";
import { ADDRESS_LIMITS, type AddressForm } from "@/lib/companies/address";

// The label is grey; the value inside it is ink, so it never reads as a placeholder.
const field = "mt-0.5 w-full rounded-md border border-cal-field-line bg-cal-card px-2 py-1.5 text-xs text-cal-ink [@media(hover:none)]:min-h-11";
const button = "rounded-lg border border-cal-border bg-cal-card px-3 py-2 text-sm text-cal-ink [@media(hover:none)]:min-h-11";

type Load = { status: "loading" } | { status: "failed" } | { status: "ready" };

// Staff only: loads a company's address from sys, lets staff fix it, saves it and moves the visit there.
// Portaled to <body> so it sits above the visit panel (z-40) and the pinned supplier card (z-50).
export default function AddressDialog({ itemId, companyId, visitName, onClose }: { itemId: string; companyId: string; visitName: string; onClose: () => void }) {
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [form, setForm] = useState<AddressForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const street = useRef<HTMLInputElement>(null);

  const fetchAddress = useCallback(
    (alive: () => boolean) => {
      setLoad({ status: "loading" });
      fetch(`/api/company-address?companyId=${encodeURIComponent(companyId)}`)
        .then(async (res) => {
          if (!res.ok) throw new Error("load failed");
          return (await res.json()) as { address: AddressForm };
        })
        .then((body) => {
          if (!alive()) return;
          setForm(body.address);
          setLoad({ status: "ready" });
        })
        .catch(() => alive() && setLoad({ status: "failed" }));
    },
    [companyId],
  );

  useEffect(() => {
    let live = true;
    fetchAddress(() => live);
    return () => {
      live = false;
    };
  }, [fetchAddress]);

  // Escape closes from anywhere, even after focus has dropped to the page (a disabled Save, a click on the backdrop).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Focus the panel so Escape works at once; once the fields exist, Street takes focus.
  useEffect(() => {
    panel.current?.focus();
  }, []);
  useEffect(() => {
    if (load.status === "ready") street.current?.focus();
  }, [load.status]);

  const town = form?.town.trim() ?? "";
  const canSave = load.status === "ready" && town !== "" && !pending && !saved;

  function set(key: keyof AddressForm, value: string) {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setSaved(null);
    setError(null);
  }

  function save() {
    if (!form || saving.current) return;
    saving.current = true;
    setPending(true);
    setError(null);
    void (async () => {
      try {
        const result = await saveVisitAddressAction(itemId, form);
        if (!result.ok) return setError(result.error);
        router.refresh();
        if (result.value === "address") return onClose();
        setSaved(
          result.value === "town"
            ? `Saved to sys. Google couldn't find the exact spot, so the visit is at the centre of ${town}.`
            : "Saved to sys. Google couldn't find this address or town, so the visit hasn't moved.",
        );
      } catch {
        setError("Couldn't reach the server. Try again.");
      } finally {
        saving.current = false;
        setPending(false);
      }
    })();
  }

  function input(key: keyof AddressForm, label: string, grow: string, ref?: React.Ref<HTMLInputElement>) {
    return (
      <label className={`block text-[11px] text-cal-ink-3 ${grow}`}>
        {label}
        <input ref={ref} value={form?.[key] ?? ""} maxLength={ADDRESS_LIMITS[key]} onChange={(e) => set(key, e.target.value)} className={field} />
      </label>
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4">
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Address of ${visitName}`}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-cal-border bg-cal-card p-4 text-sm shadow-xl outline-none"
      >
        <p className="font-semibold">Address of {visitName}</p>
        <p className="mt-0.5 text-xs text-cal-ink-3">From sys. Contracts print this address too.</p>

        {load.status === "loading" && <p className="mt-3 text-xs text-cal-ink-3">Loading address…</p>}
        {load.status === "failed" && (
          <div className="mt-3 flex items-center gap-3">
            <p className="text-xs text-cal-error-ink">Couldn't load the address.</p>
            <button type="button" onClick={() => fetchAddress(() => true)} className={button}>Try again</button>
          </div>
        )}
        {load.status === "ready" && (
          <div className="mt-3 space-y-2">
            <div className="flex gap-2">{input("street", "Street", "flex-[3]", street)}{input("number", "No.", "flex-1")}</div>
            <div className="flex gap-2">{input("area", "Area", "flex-[3]", undefined)}{input("zip", "ZIP", "flex-1")}</div>
            <div className="flex gap-2">{input("town", "Town", "flex-[3]")}{input("state", "State", "flex-1")}</div>
            {input("country", "Country", "")}
          </div>
        )}

        {error && <p className="mt-2 text-xs text-cal-error-ink">{error}</p>}
        {saved && <p role="status" className="mt-2 text-xs text-cal-ink">{saved}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={button}>{saved ? "Close" : "Cancel"}</button>
          <button type="button" disabled={!canSave} onClick={save} className="rounded-lg bg-brand px-3 py-2 text-sm text-white disabled:opacity-60 [@media(hover:none)]:min-h-11">
            {pending ? "Saving…" : "Save and move"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
