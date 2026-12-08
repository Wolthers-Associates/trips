"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { createCompanyAction, createSiteAction } from "@/app/trips/[key]/company-actions";
import { ADDRESS_LIMITS, type AddressForm } from "@/lib/companies/address";
import { emptyAddress, NAME_LIMIT, type CompanyRole } from "@/lib/companies/new-company";
import type { CompanyHit } from "@/lib/companies/search";
import { useKeyboardInset } from "./PhoneSheet";

const field = "mt-0.5 w-full rounded-md border border-cal-field-line bg-cal-card px-2 py-1.5 text-base text-cal-ink sm:text-xs [@media(hover:none)]:min-h-11";
const button = "rounded-lg border border-cal-border bg-cal-card px-3 py-2 text-sm text-cal-ink [@media(hover:none)]:min-h-11";

type Props =
  | {
      /** A new company in sys: a supplier or a buyer. */
      kind: "company";
      role: CompanyRole;
      /** What was typed in the search, as the name to start from. */
      initialName?: string;
      /** Made, or found already in sys (`existed`): the caller picks it, as if chosen from the search. */
      onCreated: (company: CompanyHit, existed: boolean) => void;
      onClose: () => void;
    }
  | {
      /** A new site of a visit's company, and the visit moved there. */
      kind: "site";
      itemId: string;
      companyName: string;
      onClose: () => void;
    };

// Staff only: the short form for a new company or a new site, saved straight to sys (same database), so no
// trip to sys and back. Portaled to <body>, above the panels (z-40) and the pinned supplier card (z-50).
export default function NewCompanyDialog(props: Props) {
  const router = useRouter();
  const [name, setName] = useState(props.kind === "company" ? (props.initialName ?? "").trim() : "");
  const [fantasyName, setFantasyName] = useState("");
  const [role, setRole] = useState<CompanyRole>(props.kind === "company" ? props.role : "supplier");
  const [address, setAddress] = useState<AddressForm>(emptyAddress);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const keyboard = useKeyboardInset();
  const { onClose } = props;

  useEffect(() => first.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const canSave = name.trim() !== "" && address.town.trim() !== "" && !pending;

  function save(e: React.FormEvent) {
    e.preventDefault();
    // A portal still passes React events up to its parents: New trip's own form must not submit too.
    e.stopPropagation();
    if (!canSave) return;
    setPending(true);
    setError(null);
    void (async () => {
      try {
        if (props.kind === "company") {
          const result = await createCompanyAction({ ...address, name, fantasyName, role });
          if (!result.ok) return setError(result.error);
          props.onCreated(result.value!.company, result.value!.existed);
          props.onClose();
        } else {
          const result = await createSiteAction(props.itemId, { ...address, name, pin });
          if (!result.ok) return setError(result.error);
          router.refresh();
          props.onClose();
        }
      } catch {
        setError("Couldn't reach the server. Try again.");
      } finally {
        setPending(false);
      }
    })();
  }

  const line = (key: keyof AddressForm, label: string, grow: string) => (
    <label className={`block text-[11px] text-cal-ink-3 ${grow}`}>
      {label}
      <input
        value={address[key]}
        maxLength={ADDRESS_LIMITS[key]}
        onChange={(e) => setAddress((a) => ({ ...a, [key]: e.target.value }))}
        className={field}
      />
    </label>
  );
  const title = props.kind === "company" ? `New ${role === "buyer" ? "buyer" : "supplier"} in sys` : `New site of ${props.companyName}`;

  return createPortal(
    // Above the phone's keyboard, so the fields and the buttons stay in view.
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4" style={{ paddingBottom: keyboard + 16 }}>
      <form
        onSubmit={save}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ maxHeight: `calc(100dvh - ${keyboard}px - 2rem)` }}
        className="flex w-full max-w-md flex-col rounded-xl border border-cal-border bg-cal-card text-sm text-cal-ink shadow-xl"
      >
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
          <p className="font-semibold">{title}</p>
          <p className="text-xs text-cal-ink-3">
            {props.kind === "company"
              ? "Saved straight to sys. Add the tax number and the rest there when you need them."
              : "Saved to sys as another place of this company, and the visit moves there."}
          </p>
          <label className="block text-[11px] text-cal-ink-3">
            {props.kind === "company" ? "Name (legal name)" : "Site name, e.g. Fazenda Boa Vista"}
            <input ref={first} value={name} maxLength={NAME_LIMIT} onChange={(e) => setName(e.target.value)} className={field} />
          </label>
          {props.kind === "company" && (
            <>
              <label className="block text-[11px] text-cal-ink-3">
                Trading name (optional)
                <input value={fantasyName} maxLength={NAME_LIMIT} onChange={(e) => setFantasyName(e.target.value)} className={field} />
              </label>
              <div className="flex gap-1" role="radiogroup" aria-label="Role">
                {(["supplier", "buyer"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={role === r}
                    onClick={() => setRole(r)}
                    className={`flex-1 rounded-md border px-2 py-1 text-sm sm:text-xs [@media(hover:none)]:min-h-11 ${role === r ? "border-brand bg-brand text-white" : "border-cal-field-line"}`}
                  >
                    {r === "supplier" ? "Supplier" : "Buyer"}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="flex gap-2">{line("street", "Street", "flex-[3]")}{line("number", "No.", "flex-1")}</div>
          <div className="flex gap-2">{line("area", "Area", "flex-[3]")}{line("zip", "ZIP", "flex-1")}</div>
          <div className="flex gap-2">{line("town", "Town", "flex-[3]")}{line("state", "State", "flex-1")}</div>
          {line("country", "Country (Brazil if empty)", "")}
          {props.kind === "site" && (
            <label className="block text-[11px] text-cal-ink-3">
              Pin from Google Maps (optional, for a farm with no street)
              <input value={pin} placeholder="-21.31, -46.73" onChange={(e) => setPin(e.target.value)} className={field} />
            </label>
          )}
          {error && <p role="alert" className="text-xs text-cal-error-ink">{error}</p>}
        </div>
        <div data-panel-actions="" className="flex flex-none justify-end gap-2 border-t border-cal-line px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <button type="button" onClick={onClose} className={button}>Cancel</button>
          <button type="submit" disabled={!canSave} className="rounded-lg bg-brand px-3 py-2 text-sm text-white disabled:opacity-60 [@media(hover:none)]:min-h-11">
            {pending ? "Saving…" : props.kind === "company" ? "Create in sys" : "Save and move"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
