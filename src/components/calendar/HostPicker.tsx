"use client";

import { useCallback, useEffect, useState, type InputHTMLAttributes } from "react";
import { useRouter } from "next/navigation";
import { addVisitHostAction } from "@/app/trips/[key]/actions";

interface Group {
  companyId: string;
  label: string;
  visited: boolean;
  contacts: { id: string; name: string; role: string | null }[];
}

const text = (c: { name: string; role: string | null }) => `${c.name}${c.role ? ` (${c.role})` : ""}`;

const ADD = "__add__";
const EMPTY = { name: "", role: "", email: "", phone: "" };
const inputClass = "w-full rounded-md border border-cal-field-line px-2 py-1.5 text-xs [@media(hover:none)]:min-h-11";

// The visit's host: the visited office's people, then every other office of the company under its town.
// "+ Add someone" saves a new person to sys under the visited office and makes them the host.
export default function HostPicker({ itemId, companyId, value, onChange, disabled = false }: { itemId: string; companyId: string; value: string; onChange: (contactId: string) => void; disabled?: boolean }) {
  const router = useRouter();
  const [groups, setGroups] = useState<Group[]>([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  // null when the list couldn't be loaded: callers keep what they already show.
  const load = useCallback(async (): Promise<Group[] | null> => {
    try {
      const d = await (await fetch(`/api/company-contacts?companyId=${companyId}`)).json();
      return Array.isArray(d?.groups) ? (d.groups as Group[]) : null;
    } catch {
      return null;
    }
  }, [companyId]);

  useEffect(() => {
    let live = true;
    load().then((g) => {
      if (live && g) setGroups(g);
    });
    return () => {
      live = false;
    };
  }, [load]);

  async function save() {
    setPending(true);
    setMessage(null);
    try {
      const res = await addVisitHostAction(itemId, { name: form.name.trim(), role: form.role.trim(), email: form.email.trim(), phone: form.phone.trim() });
      if (!res.ok || !res.value) {
        setMessage({ text: res.ok ? "Could not save." : res.error, error: true });
        refetch();
        return;
      }
      const { contactId, existing } = res.value;
      const fresh = await load();
      if (fresh) setGroups(fresh);
      onChange(contactId);
      router.refresh();
      const list = fresh ?? groups;
      const office = list.find((g) => g.visited)?.label;
      const person = list.flatMap((g) => g.contacts).find((c) => c.id === contactId)?.name;
      const text = existing
        ? person
          ? `Already in sys as ${person} — picked them.`
          : "Already in sys — picked them."
        : `Saved to ${office ?? "the office"} in sys.`;
      setMessage({ text, error: false });
      setAdding(false);
      setForm(EMPTY);
    } catch {
      setMessage({ text: "Couldn't reach the server. Try again.", error: true });
      refetch();
    } finally {
      setPending(false);
    }
  }

  // After a failed add the person may still have been saved (or added by someone else): show the list as it is now.
  function refetch() {
    load().then((g) => {
      if (g) setGroups(g);
    });
  }

  const field = (key: keyof typeof form, label: string, input: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block text-xs">
      <span className="text-cal-muted">{label}</span>
      <input {...input} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={inputClass} />
    </label>
  );

  return (
    <div>
      <select
        aria-label="Hosted by"
        value={value}
        disabled={disabled}
        onChange={(e) => (e.target.value === ADD ? (setAdding(true), setMessage(null)) : onChange(e.target.value))}
        className="mt-2 w-full rounded-md border border-cal-field-line px-2 py-1.5 text-base sm:text-xs [@media(hover:none)]:min-h-11"
      >
        <option value="">No host yet</option>
        {groups.map((g) =>
          g.visited ? (
            g.contacts.map((c) => <option key={c.id} value={c.id}>{text(c)}</option>)
          ) : (
            <optgroup key={g.companyId} label={g.label}>
              {g.contacts.map((c) => <option key={c.id} value={c.id}>{text(c)}</option>)}
            </optgroup>
          ),
        )}
        <option value={ADD}>+ Add someone</option>
      </select>
      {adding && (
        <div className="mt-2 space-y-2 rounded-md border border-cal-field-line p-2">
          {field("name", "Name", { autoComplete: "name" })}
          {field("role", "Role")}
          {field("email", "Email", { type: "email", inputMode: "email", autoComplete: "email" })}
          {field("phone", "Phone", { type: "tel", inputMode: "tel", autoComplete: "tel" })}
          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={pending || !form.name.trim()} className="rounded-md bg-brand px-3 py-1.5 text-xs text-white disabled:opacity-50 [@media(hover:none)]:min-h-11">
              Save
            </button>
            <button type="button" onClick={() => setAdding(false)} className="rounded-md border border-cal-field-line px-3 py-1.5 text-xs [@media(hover:none)]:min-h-11">
              Cancel
            </button>
          </div>
        </div>
      )}
      {message && <p className={`mt-1 text-xs ${message.error ? "text-cal-error-ink" : "text-cal-muted"}`}>{message.text}</p>}
    </div>
  );
}
