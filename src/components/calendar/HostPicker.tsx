"use client";

import { useEffect, useState } from "react";

interface Group {
  companyId: string;
  label: string;
  visited: boolean;
  contacts: { id: string; name: string; role: string | null }[];
}

const text = (c: { name: string; role: string | null }) => `${c.name}${c.role ? ` (${c.role})` : ""}`;

// The visit's host: the visited office's people, then every other office of the company under its town.
// itemId is for the "Add someone" form (a later task).
export default function HostPicker({ companyId, value, onChange }: { itemId: string; companyId: string; value: string; onChange: (contactId: string) => void }) {
  const [groups, setGroups] = useState<Group[]>([]);

  useEffect(() => {
    let live = true;
    fetch(`/api/company-contacts?companyId=${companyId}`)
      .then((r) => r.json())
      .then((d) => live && setGroups(d.groups ?? []))
      .catch(() => live && setGroups([]));
    return () => {
      live = false;
    };
  }, [companyId]);

  return (
    <select
      aria-label="Hosted by"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="mt-2 w-full rounded-md border border-cal-field-line px-2 py-1.5 text-xs [@media(hover:none)]:min-h-11"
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
    </select>
  );
}
